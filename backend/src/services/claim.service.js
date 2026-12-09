const prisma = require('../config/prisma');
const AppError = require('../utils/AppError');
const { serializeClaim, serializeItem } = require('../utils/lostFoundSerializers');

const isModerator = (u) => u.role === 'moderator' || u.role === 'administrator';
const CLAIMANT = { select: { id: true, fullName: true, phone: true, email: true } };
const POSTER = { select: { id: true, fullName: true, phone: true, email: true } };

function notify(client, userId, itemId, title, message) {
  return client.notification.create({
    data: { userId, type: 'claim_update', title, message: message.slice(0, 500), relatedType: 'lost_found_item', relatedId: itemId },
  });
}

// FR-47: a citizen claims a found item, with proof of ownership
async function createClaim(user, itemId, body, images = []) {
  const item = await prisma.lostFoundItem.findUnique({ where: { id: itemId } });
  if (!item || item.status === 'removed') throw new AppError('Item not found.', 404, 'ITEM_NOT_FOUND');
  if (item.userId === user.id) throw new AppError('You cannot claim your own post.', 403, 'FORBIDDEN');
  if (item.itemType !== 'found') {
    throw new AppError('Only found items can be claimed. For a lost item, check the suggested matches.', 400, 'CLAIM_ON_LOST');
  }
  if (item.status !== 'active') throw new AppError('This item is no longer open for claims.', 409, 'ITEM_NOT_ACTIVE');

  const open = await prisma.claim.findFirst({
    where: { itemId, claimantId: user.id, status: { in: ['pending', 'approved'] } },
    select: { id: true },
  });
  if (open) throw new AppError('You already have a claim on this item.', 409, 'CLAIM_EXISTS');

  const claim = await prisma.claim.create({
    data: {
      itemId,
      claimantId: user.id,
      proofDescription: body.proof_description,
      proofPhotoUrl: images[0] ?? null,
      verificationAnswer: body.verification_answer ?? null,
      status: 'pending',
    },
  });
  await notify(prisma, item.userId, itemId, 'New claim on your found item', `Someone submitted a claim on "${item.itemName}". Please review it.`);
  return serializeClaim(claim);
}

// The poster and moderators can list the claims on an item.
async function listClaims(user, itemId) {
  const item = await prisma.lostFoundItem.findUnique({ where: { id: itemId }, include: { user: POSTER } });
  if (!item) throw new AppError('Item not found.', 404, 'ITEM_NOT_FOUND');
  if (item.userId !== user.id && !isModerator(user)) {
    throw new AppError('Only the poster or a moderator can see the claims.', 403, 'FORBIDDEN');
  }
  const claims = await prisma.claim.findMany({ where: { itemId }, orderBy: { createdAt: 'desc' }, include: { claimant: CLAIMANT } });
  // Contact details appear only for an approved claim (FR-49)
  return claims.map((c) => serializeClaim(c, { showContact: true, poster: item.user }));
}

// FR-48: the poster or a moderator approves or rejects a claim
async function reviewClaim(user, claimId, { status, note }) {
  return prisma.$transaction(async (tx) => {
    const claim = await tx.claim.findUnique({ where: { id: claimId }, include: { item: { include: { user: POSTER } }, claimant: CLAIMANT } });
    if (!claim) throw new AppError('Claim not found.', 404, 'CLAIM_NOT_FOUND');

    const moderator = isModerator(user);
    const isPoster = claim.item.userId === user.id;
    if (!isPoster && !moderator) throw new AppError('Only the poster or a moderator can review a claim.', 403, 'FORBIDDEN');
    if (claim.status !== 'pending') throw new AppError('This claim was already reviewed.', 409, 'CLAIM_REVIEWED');
    if (claim.item.status !== 'active') throw new AppError('This item is no longer open for claims.', 409, 'ITEM_NOT_ACTIVE');

    const updated = await tx.claim.update({ where: { id: claimId }, data: { status, reviewedById: user.id, reviewedAt: new Date() } });
    if (status === 'approved') await tx.lostFoundItem.update({ where: { id: claim.itemId }, data: { status: 'claimed' } });

    // FR-54: moderator decisions are logged
    if (moderator) {
      await tx.moderationLog.create({
        data: { actorId: user.id, action: status === 'approved' ? 'approve_claim' : 'reject_claim', targetType: 'claim', targetId: claimId, note: note ?? null },
      });
    }

    // FR-50: the claimant is told about every decision. The poster is told if a moderator decided.
    const title = status === 'approved' ? 'Your claim was approved' : 'Your claim was rejected';
    const msg = `${title} for "${claim.item.itemName}".${note ? ` Note: ${note}` : ''}`;
    await notify(tx, claim.claimantId, claim.itemId, title, msg);
    if (!isPoster) await notify(tx, claim.item.userId, claim.itemId, `A moderator ${status} a claim`, msg);

    return serializeClaim({ ...updated, claimant: claim.claimant }, { showContact: true, poster: claim.item.user });
  });
}

// The claimant sees own claims. The poster's contact is shown only after approval.
async function myClaims(user) {
  const rows = await prisma.claim.findMany({
    where: { claimantId: user.id },
    orderBy: { createdAt: 'desc' },
    include: { item: { include: { user: POSTER, area: { select: { id: true, nameEn: true, nameBn: true } } } } },
    take: 50,
  });
  return rows.map((c) => ({
    ...serializeClaim(c, { showContact: true, poster: c.item.user }),
    item: serializeItem(c.item),
  }));
}

// FR-53: report a suspicious listing
async function reportItem(user, itemId, { reason }) {
  const item = await prisma.lostFoundItem.findUnique({ where: { id: itemId }, select: { id: true, userId: true, status: true } });
  if (!item || item.status === 'removed') throw new AppError('Item not found.', 404, 'ITEM_NOT_FOUND');
  if (item.userId === user.id) throw new AppError('You cannot report your own post.', 400, 'INVALID_REPORT');

  const again = await prisma.listingReport.findFirst({ where: { itemId, reporterId: user.id, status: 'pending' }, select: { id: true } });
  if (again) throw new AppError('You have already reported this listing.', 409, 'ALREADY_REPORTED');

  const r = await prisma.listingReport.create({ data: { itemId, reporterId: user.id, reason, status: 'pending' } });
  return { id: r.id, item_id: itemId, status: r.status };
}

module.exports = { createClaim, listClaims, reviewClaim, myClaims, reportItem };
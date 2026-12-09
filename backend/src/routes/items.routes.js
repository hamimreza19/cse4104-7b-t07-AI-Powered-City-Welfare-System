const router = require('express').Router();
const validate = require('../middleware/validate');
const { authenticate, citizenOnly } = require('../middleware/auth');
const { uploadImages } = require('../middleware/upload');
const v = require('../validators/lostFound.validator');
const c = require('../controllers/lostFound.controller');

// Logged-in users get the owner/moderator view. Visitors without a token get the public view.
const optionalAuth = (req, res, next) => (req.headers.authorization ? authenticate(req, res, next) : next());

const id = validate(v.idParamSchema, 'params');

// Public
router.get('/', validate(v.listQuerySchema, 'query'), c.listItems);
router.get('/:id', optionalAuth, id, c.getItem);

// Citizen: the photo goes in the "photo" field. The upload runs first so the text fields are readable.
router.post('/', authenticate, citizenOnly, ...uploadImages('photo', 1), validate(v.createItemSchema), c.createItem);

// Owner
router.put('/:id', authenticate, citizenOnly, id, ...uploadImages('photo', 1), validate(v.updateItemSchema), c.updateItem);
router.patch('/:id/close', authenticate, citizenOnly, id, c.closeItem);
router.delete('/:id', authenticate, citizenOnly, id, c.deleteItem);
router.get('/:id/matches', authenticate, citizenOnly, id, c.listMatches);

// Claims. The poster (a citizen) or a moderator can list them, so the service checks who is asking.
router.post('/:id/claims', authenticate, citizenOnly, id, ...uploadImages('proof_photo', 1), validate(v.createClaimSchema), c.createClaim);
router.get('/:id/claims', authenticate, id, c.listClaims);
router.post('/:id/report', authenticate, citizenOnly, id, validate(v.reportItemSchema), c.reportItem);

module.exports = router;
jest.mock('node-cron', () => ({ schedule: jest.fn((e, fn) => ({ expr: e, fn })) }));
jest.mock('../src/config/env', () => ({ enableJobs: true }));
jest.mock('../src/services/news.service', () => ({ collectNews: jest.fn(), archiveOldNews: jest.fn() }));

const cron = require('node-cron');
const env = require('../src/config/env');
const job = require('../src/jobs/news.job');

beforeEach(() => jest.clearAllMocks());

test('schedules two jobs in Dhaka time', () => {
  env.enableJobs = true;
  job.start();
  expect(cron.schedule).toHaveBeenCalledTimes(2);
  expect(cron.schedule.mock.calls[0][2]).toEqual({ timezone: 'Asia/Dhaka' });
});

test('does nothing when jobs are off', () => {
  env.enableJobs = false;
  jest.spyOn(console, 'log').mockImplementation(() => {});
  expect(job.start()).toEqual([]);
  expect(cron.schedule).not.toHaveBeenCalled();
});

test('run() never throws when the task fails', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  await expect(job.run('x', () => Promise.reject(new Error('boom')))).resolves.toBeUndefined();
});
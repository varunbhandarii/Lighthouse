import { Hono } from 'hono';

type SchedulerResponse = {
  status: 'success';
  message: string;
};

export const scheduler = new Hono();

scheduler.post('/nightly-calibration', (c) => {
  console.log('[Lighthouse] nightly calibration scaffold invoked');

  return c.json<SchedulerResponse>(
    {
      status: 'success',
      message: 'Lighthouse nightly calibration scaffold completed.',
    },
    200,
  );
});

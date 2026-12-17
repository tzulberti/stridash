import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  downloadFit,
  getActivityDetail,
  getActivityPerformanceCondition,
  getBloodPressureRange,
  getFitnessAge,
  getMaxMetRange,
  getTrainingStatus,
  getProfile,
  getWeightRange,
  linkGearToActivity,
  listActivities,
  listDevices,
  listGear,
  listGearActivities,
  verifyToken,
} from '../src/providers/garmin/api.js';
import { GarminError } from '../src/providers/garmin/sso.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubStatus(status: number): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      status === 204 ? new Response(null, { status }) : new Response('{}', { status }),
    ),
  );
}

function stubJson(body: unknown, status = 200): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(JSON.stringify(body), {
          status,
          headers: { 'content-type': 'application/json' },
        }),
    ),
  );
}

describe('verifyToken', () => {
  it.each([200, 201, 204])('accepts a %i response', async (status) => {
    stubStatus(status);
    await expect(verifyToken('token')).resolves.toBe(true);
  });

  it.each([301, 400, 401, 403, 429, 500, 503])('rejects a %i response', async (status) => {
    stubStatus(status);
    await expect(verifyToken('token')).resolves.toBe(false);
  });
});

describe('Garmin API payloads', () => {
  it('returns {} for a non-object profile and degrades malformed lists to []', async () => {
    stubJson(null);
    await expect(getProfile('token')).resolves.toEqual({});
    await expect(listActivities('token', 0, 20)).resolves.toEqual([]);
    await expect(listGear('token')).resolves.toEqual([]);
    await expect(listDevices('token')).resolves.toEqual([]);

    stubJson('<not json>', 200);
    await expect(getProfile('token')).resolves.toEqual({});
    await expect(listActivities('token', 0, 20)).resolves.toEqual([]);
  });

  it('filters gear-activity and device rows to usable entries', async () => {
    stubJson([{ activityId: 1 }, { activityId: '2' }, { activityId: undefined }, null]);
    await expect(listGearActivities('token', 'gear-1')).resolves.toEqual([
      { activityId: 1 },
      { activityId: '2' },
    ]);

    stubJson([
      {
        deviceId: 42,
        productDisplayName: 'Forerunner 955 Solar',
        deviceTypePk: 9001,
        partNumber: '010-1',
      },
      { productDisplayName: 'No id' },
      null,
    ]);
    await expect(listDevices('token')).resolves.toEqual([
      {
        deviceId: 42,
        productDisplayName: 'Forerunner 955 Solar',
        deviceTypePk: 9001,
        partNumber: '010-1',
      },
    ]);
  });

  it('links gear to an activity with a PUT request', async () => {
    const fetchMock = vi.fn(async () => new Response('', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await linkGearToActivity('token', 'gear-1', '42');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://connectapi.garmin.com/gear-service/gear/link/gear-1/activity/42',
      expect.objectContaining({ method: 'PUT' }),
    );

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 409 })),
    );
    await expect(linkGearToActivity('token', 'gear-1', '42')).rejects.toMatchObject({
      kind: 'CONNECTION',
      message: 'Garmin gear link for 42 returned HTTP 409',
    });
  });

  it('synthesizes the row + device from an activity detail', async () => {
    stubJson({
      activityId: 123,
      activityName: 'Morning Run',
      summaryDTO: {
        startTimeGMT: '2026-11-11 06:30:00',
        distance: 10_000,
        duration: 3_600,
        trainingEffect: 3.2,
        normalizedPower: 240,
        vO2MaxValue: 51,
      },
      activityTypeDTO: { typeKey: 'running' },
      metadataDTO: {
        lastUpdateDate: '2026-11-11T11:13:12.0',
        manufacturer: 'GARMIN',
        deviceMetaDataDTO: { deviceId: 42, deviceTypePk: 9001 },
      },
    });

    await expect(getActivityDetail('token', '123')).resolves.toMatchObject({
      lastUpdateDate: '2026-11-11T11:13:12.0',
      device: { deviceId: '42', deviceTypePk: 9001, manufacturer: 'GARMIN' },
      row: {
        activityId: 123,
        activityName: 'Morning Run',
        startTimeGMT: '2026-11-11 06:30:00',
        distance: 10_000,
        duration: 3_600,
        aerobicTrainingEffect: 3.2,
        normPower: 240,
        vO2MaxValue: 51,
        activityType: { typeKey: 'running' },
      },
    });
  });

  it('returns null for non-200 or non-object activity details', async () => {
    stubStatus(404);
    await expect(getActivityDetail('token', '123')).resolves.toBeNull();

    stubJson(null);
    await expect(getActivityDetail('token', '123')).resolves.toBeNull();
  });

  it('downloads the FIT payload and reports a non-2xx response', async () => {
    const fit = Buffer.from('fit-bytes');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(fit, { status: 200 })),
    );
    await expect(downloadFit('token', '123')).resolves.toEqual(fit);

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('missing', { status: 404 })),
    );
    const err = await downloadFit('token', '123').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GarminError);
    expect(err).toMatchObject({
      kind: 'CONNECTION',
      message: 'FIT download for 123 returned HTTP 404',
    });
  });
});

describe('Garmin performance condition and training status', () => {
  it('reads the first non-null directPerformanceCondition sample from chart details', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        metricDescriptors: [
          { metricsIndex: 0, key: 'directTimestamp' },
          { metricsIndex: 1, key: 'directPerformanceCondition' },
        ],
        activityDetailMetrics: [
          { metrics: [1000, null] },
          { metrics: [2000, 2] },
          { metrics: [3000, -1] },
        ],
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(getActivityPerformanceCondition('token', '123')).resolves.toBe(2);
    expect(String(fetchMock.mock.calls[0]![0])).toContain(
      '/activity-service/activity/123/details?maxChartSize=200&maxPolylineSize=0',
    );
  });

  it('returns null when the chart has no performance condition or endpoint fails', async () => {
    stubJson({ metricDescriptors: [{ metricsIndex: 0, key: 'directHeartRate' }] });
    await expect(getActivityPerformanceCondition('token', '123')).resolves.toBeNull();

    stubJson({
      metricDescriptors: [{ metricsIndex: 1, key: 'directPerformanceCondition' }],
      activityDetailMetrics: [{ metrics: [1, null] }],
    });
    await expect(getActivityPerformanceCondition('token', '123')).resolves.toBeNull();

    stubStatus(404);
    await expect(getActivityPerformanceCondition('token', '123')).resolves.toBeNull();
  });

  it('selects preferred or primary device training status for a date', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        mostRecentTrainingStatus: {
          latestTrainingStatusData: {
            '1': {
              trainingStatus: 7,
              trainingStatusFeedbackPhrase: 'PRODUCTIVE_2',
              fitnessTrend: 3,
              calendarDate: '2026-11-30',
              primaryTrainingDevice: false,
            },
            '42': {
              trainingStatus: 4,
              trainingStatusFeedbackPhrase: 'MAINTAINING_2',
              fitnessTrend: 2,
              calendarDate: '2026-11-30',
              primaryTrainingDevice: true,
            },
          },
        },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(getTrainingStatus('token', '2026-11-30')).resolves.toEqual({
      calendarDate: '2026-11-30',
      deviceId: '42',
      trainingStatus: 4,
      trainingStatusFeedbackPhrase: 'MAINTAINING_2',
      fitnessTrend: 2,
    });
    await expect(getTrainingStatus('token', '2026-11-30', '1')).resolves.toMatchObject({
      deviceId: '1',
      trainingStatusFeedbackPhrase: 'PRODUCTIVE_2',
    });
    expect(String(fetchMock.mock.calls[0]![0])).toContain(
      '/metrics-service/metrics/trainingstatus/aggregated/2026-11-30',
    );
  });

  it('returns null for dates without training status or failed responses', async () => {
    stubJson({ userId: 1 });
    await expect(getTrainingStatus('token', '2024-01-01')).resolves.toBeNull();

    stubJson({ mostRecentTrainingStatus: { latestTrainingStatusData: {} } });
    await expect(getTrainingStatus('token', '2024-01-01')).resolves.toBeNull();

    stubStatus(500);
    await expect(getTrainingStatus('token', '2026-11-30')).resolves.toBeNull();
  });
});

describe('Garmin VO2 max and fitness age', () => {
  it('parses maxmet generic and cycling rows from a daily range', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json([
        {
          userId: 1,
          generic: {
            calendarDate: '2026-12-16',
            vo2MaxPreciseValue: 49.6,
            vo2MaxValue: 50,
            fitnessAge: null,
            fitnessAgeDescription: null,
            maxMetCategory: 0,
            sport: 'RUNNING',
            subSport: 'GENERIC',
          },
          cycling: null,
          heatAltitudeAcclimation: { calendarDate: '2026-12-16' },
        },
        {
          userId: 1,
          generic: null,
          cycling: {
            calendarDate: '2026-11-22',
            vo2MaxPreciseValue: 50,
            vo2MaxValue: 50,
            maxMetCategory: 1,
            sport: 'CYCLING',
            subSport: 'VIRTUAL_ACTIVITY',
          },
        },
        { userId: 1, generic: null, cycling: null },
      ]),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(getMaxMetRange('token', '2026-12-01', '2026-12-16')).resolves.toEqual([
      {
        dateKey: '2026-12-16',
        sport: 'RUNNING',
        subSport: 'GENERIC',
        vo2maxPrecise: 49.6,
        vo2max: 50,
        fitnessAge: null,
        fitnessAgeDescription: null,
        maxMetCategory: 0,
        raw: expect.objectContaining({ vo2MaxPreciseValue: 49.6 }),
      },
      {
        dateKey: '2026-11-22',
        sport: 'CYCLING',
        subSport: 'VIRTUAL_ACTIVITY',
        vo2maxPrecise: 50,
        vo2max: 50,
        fitnessAge: null,
        fitnessAgeDescription: null,
        maxMetCategory: 1,
        raw: expect.objectContaining({ sport: 'CYCLING' }),
      },
    ]);
    expect(String(fetchMock.mock.calls[0]![0])).toContain(
      '/metrics-service/metrics/maxmet/daily/2026-12-01/2026-12-16',
    );
  });

  it('parses fitness age and treats empty or failed responses safely', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        chronologicalAge: 43,
        fitnessAge: 37.42,
        achievableFitnessAge: 37.15,
        previousFitnessAge: 37.42,
        components: { bmi: { value: 25.4 } },
        lastUpdated: '2026-12-16T00:00:00.0',
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(getFitnessAge('token', '2026-12-16')).resolves.toMatchObject({
      dateKey: '2026-12-16',
      chronologicalAge: 43,
      fitnessAge: 37.42,
      achievableFitnessAge: 37.15,
      previousFitnessAge: 37.42,
      lastUpdatedAt: new Date('2026-12-16T00:00:00.000Z'),
      components: { bmi: { value: 25.4 } },
    });
    expect(String(fetchMock.mock.calls[0]![0])).toContain(
      '/fitnessage-service/fitnessage/v2/2026-12-16',
    );

    stubStatus(404);
    await expect(getMaxMetRange('token', '2026-12-01', '2026-12-16')).resolves.toEqual([]);
    await expect(getFitnessAge('token', '2026-12-16')).resolves.toBeNull();

    stubStatus(500);
    await expect(getMaxMetRange('token', '2026-12-01', '2026-12-16')).rejects.toBeInstanceOf(
      GarminError,
    );
    await expect(getFitnessAge('token', '2026-12-16')).rejects.toBeInstanceOf(GarminError);
  });
});

describe('Garmin health endpoints', () => {
  it('fetches weight and blood-pressure ranges with includeAll', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes('/weight-service/')) {
        return new Response(JSON.stringify({ dateWeightList: [{ weight: 82_500 }] }), {
          status: 200,
        });
      }
      return new Response(
        JSON.stringify({ measurementSummaries: [{ measurements: [{ systolic: 120 }] }] }),
        { status: 200 },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(getWeightRange('token', '2026-11-01', '2026-11-30')).resolves.toMatchObject({
      dateWeightList: [{ weight: 82_500 }],
    });
    await expect(getBloodPressureRange('token', '2026-11-01', '2026-11-30')).resolves.toMatchObject(
      { measurementSummaries: [{ measurements: [{ systolic: 120 }] }] },
    );

    expect(String(fetchMock.mock.calls[0]![0])).toContain(
      '/weight-service/weight/range/2026-11-01/2026-11-30?includeAll=true',
    );
    expect(String(fetchMock.mock.calls[1]![0])).toContain(
      '/bloodpressure-service/bloodpressure/2026-11-01/2026-11-30?includeAll=true',
    );
  });

  it('treats 404 as empty and non-2xx as a connection error', async () => {
    stubStatus(404);
    await expect(getWeightRange('token', 'a', 'b')).resolves.toEqual({ dateWeightList: [] });
    await expect(getBloodPressureRange('token', 'a', 'b')).resolves.toEqual({
      measurementSummaries: [],
    });

    stubStatus(500);
    await expect(getWeightRange('token', 'a', 'b')).rejects.toBeInstanceOf(GarminError);
    await expect(getBloodPressureRange('token', 'a', 'b')).rejects.toBeInstanceOf(GarminError);
  });
});

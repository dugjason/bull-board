import { act } from '@testing-library/react';
import { OverviewSummary } from '../../src/components/OverviewSummary/OverviewSummary';
import { QueueVolume } from '../../src/components/QueueCard/QueueVolume/QueueVolume';
import { useSettingsStore } from '../../src/hooks/useSettings';
import { createWrapper, makeQueue, render } from '../testUtils';

jest.mock('../../src/components/ThroughputAreaChart/ThroughputAreaChart', () => ({
  ThroughputAreaChart: () => null,
}));

const advance = (ms: number) => act(async () => jest.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-01-01T12:05:00Z') });
});

afterEach(() => {
  jest.useRealTimers();
});

function renderOverview(pollingInterval: number) {
  useSettingsStore.setState({ pollingInterval, overview: { volumeRange: '7d' } });
  const api = {
    getHistoryMetrics: jest.fn().mockResolvedValue({
      completed: [{ ts: Date.now(), value: 1 }],
      failed: [],
    }),
    getLatencyMetrics: jest.fn().mockResolvedValue([]),
    getMetrics: jest.fn().mockResolvedValue({}),
  };
  const { Wrapper } = createWrapper({
    api,
    uiConfig: { hasHistoryProvider: true, hasLatencyHistory: true },
  });
  render(
    <Wrapper>
      <OverviewSummary queues={[makeQueue('visible'), makeQueue('hidden')]} />
      <QueueVolume queueName="visible" enabled />
    </Wrapper>
  );
  return api;
}

it('polls recorded metrics once per minute and switches immediately to live throughput', async () => {
  const api = renderOverview(5);
  await advance(59_000);
  // Current and previous totals, two queues (one shared with a card), and queue age.
  expect(api.getHistoryMetrics).toHaveBeenCalledTimes(5);
  expect(api.getLatencyMetrics).toHaveBeenCalledTimes(2);
  await advance(2_000);
  expect(api.getHistoryMetrics).toHaveBeenCalledTimes(10);
  expect(api.getLatencyMetrics).toHaveBeenCalledTimes(4);

  act(() => useSettingsStore.setState({ overview: { volumeRange: '60m' } }));
  expect(api.getMetrics).toHaveBeenCalledTimes(2);
  await advance(5_000);
  expect(api.getMetrics).toHaveBeenCalledTimes(4);
});

it('respects slower polling and still loads new ranges with polling off', async () => {
  const api = renderOverview(120);
  await advance(119_000);
  expect(api.getHistoryMetrics).toHaveBeenCalledTimes(5);
  await advance(2_000);
  expect(api.getHistoryMetrics).toHaveBeenCalledTimes(10);
  act(() => useSettingsStore.setState({ pollingInterval: 0, overview: { volumeRange: '30d' } }));
  expect(api.getHistoryMetrics).toHaveBeenCalledWith(
    expect.objectContaining({ granularity: 'day' })
  );
  await advance(1_000);
  api.getHistoryMetrics.mockClear();
  api.getLatencyMetrics.mockClear();
  await advance(180_000);
  expect(api.getHistoryMetrics).not.toHaveBeenCalled();
  expect(api.getLatencyMetrics).not.toHaveBeenCalled();
});

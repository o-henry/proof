import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { WitnessReportPanel } from '../src/components/WitnessReportPanel.js';
import { translate } from '../src/i18n.js';
import type { PhysicalAsset } from '../src/lib/models.js';
import { submitWitness } from '../src/lib/api.js';

vi.mock('../src/lib/api.js', () => ({ submitWitness: vi.fn() }));

const asset: PhysicalAsset = {
  id: 'pilot:demo-campus:elevator-a',
  schemaId: 'accessibility/elevator_status',
  displayName: 'Demo Elevator A',
  parentPlaceName: 'Synthetic Demo Campus',
  location: { latitude: 0, longitude: 0, geofenceRadiusMeters: 75 },
  publicLocationPrecision: 'building',
  status: 'active',
  metadata: { synthetic: true },
};

describe('witness sharing opt-in', () => {
  it('does not call observation ingest while sharing remains off', async () => {
    const user = userEvent.setup();
    const getCurrentPosition = vi.fn((success: PositionCallback) =>
      success({ coords: { latitude: 0, longitude: 0, accuracy: 5 } } as GeolocationPosition),
    );
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });
    const onStoreReceipt = vi.fn(async () => Promise.resolve());

    render(
      <WitnessReportPanel
        asset={asset}
        registryVersion="2026-07-11.p0"
        installationEpochId="test-installation-epoch-0001"
        isSharingEnabled={false}
        onSharingChange={vi.fn()}
        onStoreReceipt={onStoreReceipt}
        onObservationAccepted={vi.fn(async () => Promise.resolve())}
        onClose={vi.fn()}
        t={(key) => translate('en', key)}
      />,
    );

    await user.click(screen.getByRole('radio', { name: 'Working' }));
    await user.click(screen.getByRole('button', { name: 'Check my location' }));
    await screen.findByText(/Exact coordinates were discarded/u);
    await user.click(screen.getByRole('button', { name: 'Prepare payload preview' }));
    await screen.findByText('Exact request preview');

    const submit = screen.getByRole('button', { name: 'Share this observation' });
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    await user.click(submit);
    expect(submitWitness).not.toHaveBeenCalled();
    expect(onStoreReceipt).not.toHaveBeenCalled();
  });
});

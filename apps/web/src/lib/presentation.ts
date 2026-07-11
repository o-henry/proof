import type { CopyKey } from '../i18n.js';
import type { StatusTone } from '../components/StatusLabel.js';
import type { AssetStatusResponse, ServiceStatusResponse } from './models.js';

export function networkPresentation(
  status: ServiceStatusResponse['snapshot']['status'],
  t: (key: CopyKey) => string,
): { readonly label: string; readonly tone: StatusTone } {
  switch (status) {
    case 'observed_normal':
      return { label: t('networkNormal'), tone: 'fresh' };
    case 'elevated_failure':
      return { label: t('networkElevated'), tone: 'warning' };
    case 'insufficient_evidence':
      return { label: t('networkInsufficient'), tone: 'unknown' };
  }
}

export function witnessPresentation(
  status: AssetStatusResponse['witness']['status'],
  t: (key: CopyKey) => string,
): { readonly label: string; readonly tone: StatusTone } {
  switch (status) {
    case 'single_witness':
      return { label: t('witnessSingle'), tone: 'changed' };
    case 'corroborated':
      return { label: t('witnessCorroborated'), tone: 'fresh' };
    case 'conflicting':
      return { label: t('witnessConflicting'), tone: 'warning' };
    case 'expired':
      return { label: t('witnessExpired'), tone: 'unknown' };
    case 'official_only':
      return { label: t('witnessOfficial'), tone: 'changed' };
    case 'unknown':
      return { label: t('witnessUnknown'), tone: 'unknown' };
  }
}

export function stateLabel(stateCode: string | undefined, t: (key: CopyKey) => string): string {
  switch (stateCode) {
    case 'working':
      return t('working');
    case 'broken':
      return t('broken');
    case 'unable_to_verify':
      return t('unableToVerify');
    default:
      return t('unknown');
  }
}

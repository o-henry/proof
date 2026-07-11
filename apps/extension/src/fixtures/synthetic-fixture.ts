import { createSyntheticAdapter } from '../adapters/synthetic.js';
import { bootContentScript } from '../content/boot.js';
import { extensionOrigin } from '../source/source-policy.js';

bootContentScript([createSyntheticAdapter({ extensionOrigin: extensionOrigin() })]);

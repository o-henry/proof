import { createChatGptAdapter } from '../adapters/chatgpt.js';
import { createSyntheticAdapter } from '../adapters/synthetic.js';
import { extensionOrigin } from '../source/source-policy.js';
import { bootContentScript } from './boot.js';

const ownOrigin = extensionOrigin();
bootContentScript([
  createChatGptAdapter({ extensionOrigin: ownOrigin }),
  createSyntheticAdapter({ extensionOrigin: ownOrigin }),
]);

import type { ExtensionMessage, ExtensionResponse } from './types';

export function sendMessage(
  message: ExtensionMessage,
): Promise<ExtensionResponse> {
  return browser.runtime.sendMessage(message) as Promise<ExtensionResponse>;
}

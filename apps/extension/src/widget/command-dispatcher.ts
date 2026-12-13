export type KeyboardCommandName = 'assist-apply' | 'confirm-fill';

export type StubClickEvent = {
  preventDefault: () => void;
  stopPropagation: () => void;
};

export type CommandHandlerState = {
  busy: string | null;
  restoringAssist: boolean;
  reviewMode: boolean;
  openPanel: () => void;
  assistApply: (event: StubClickEvent) => void;
  confirmFill: (event: StubClickEvent) => void;
};

export function createStubClickEvent(): StubClickEvent {
  return {
    preventDefault: () => undefined,
    stopPropagation: () => undefined,
  };
}

export function dispatchKeyboardCommand(
  command: string,
  state: CommandHandlerState,
): boolean {
  if (state.busy || state.restoringAssist) {
    return false;
  }

  const stubEvent = createStubClickEvent();
  if (command === 'assist-apply') {
    state.openPanel();
    state.assistApply(stubEvent);
    return true;
  }

  if (command === 'confirm-fill') {
    if (!state.reviewMode) {
      return false;
    }
    state.confirmFill(stubEvent);
    return true;
  }

  return false;
}

export type NextActionType =
  | 'Follow up'
  | 'Wait'
  | 'Prepare for interview'
  | 'Send thank-you email'
  | 'Archive rejection'
  | 'Negotiate offer';

export type NextActionSignal = {
  source: string;
  detail: string;
};

export type NextActionSuggestion = {
  applicationId: string;
  company: string;
  role: string;
  action: NextActionType;
  explanation: string;
  priority: number;
  signals: NextActionSignal[];
};

export type NextActionApplicationContext = {
  id: string;
  company: string;
  role: string;
  status: string;
};

export type NextActionFollowupContext = {
  status: string;
  scheduledAt: Date;
};

export type NextActionResponseContext = {
  outcome: string;
  responseType: string;
  receivedAt: Date;
};

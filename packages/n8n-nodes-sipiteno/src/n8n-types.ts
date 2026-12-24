export type ICredentialType = {
  name: string;
  displayName: string;
  documentationUrl?: string;
  properties: Array<Record<string, unknown>>;
};

export type INodeTypeDescription = Record<string, unknown>;

export type IExecuteFunctions = {
  getInputData: () => Array<{ json: Record<string, unknown> }>;
  getNodeParameter: (name: string, itemIndex: number, fallback?: unknown) => unknown;
  getCredentials: (name: string) => Promise<Record<string, unknown>>;
  continueOnFail: () => boolean;
  helpers: {
    httpRequest: (opts: Record<string, unknown>) => Promise<unknown>;
  };
};

export type INodeExecutionData = {
  json: Record<string, unknown>;
  pairedItem?: { item: number };
};

export type INodeType = {
  description: INodeTypeDescription;
  execute: (this: IExecuteFunctions) => Promise<INodeExecutionData[][]>;
};

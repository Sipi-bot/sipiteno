import type { IExecuteFunctions, INodeExecutionData, INodeType } from "../../src/n8n-types.js";
import { callSipiteno, type Operation } from "../../src/client.js";

const OPERATIONS: Operation[] = [
  "preflight",
  "sanctionsScreen",
  "euVatVerify",
  "ibanCheck",
  "vendorLegalAudit",
];

function asOperation(value: unknown): Operation {
  const op = String(value || "");
  if ((OPERATIONS as string[]).includes(op)) return op as Operation;
  throw new Error(`Unknown Sipiteno operation: ${op}`);
}

export class Sipiteno implements INodeType {
  description = {
    displayName: "Sipiteno",
    name: "sipiteno",
    icon: "file:sipiteno.svg",
    group: ["transform"],
    version: 1,
    subtitle: '={{$parameter["operation"]}}',
    description: "Run Sipiteno x402 preflight and compliance checks",
    defaults: { name: "Sipiteno" },
    inputs: ["main"],
    outputs: ["main"],
    credentials: [{ name: "sipitenoApi", required: false }],
    properties: [
      {
        displayName: "Operation",
        name: "operation",
        type: "options",
        noDataExpression: true,
        options: [
          { name: "Preflight x402 Seller", value: "preflight" },
          { name: "Sanctions Screen", value: "sanctionsScreen" },
          { name: "EU VAT Verify", value: "euVatVerify" },
          { name: "IBAN Check", value: "ibanCheck" },
          { name: "Vendor Legal Audit", value: "vendorLegalAudit" },
        ],
        default: "preflight",
      },
      {
        displayName: "Free Preview",
        name: "preview",
        type: "boolean",
        default: true,
        description: "Use the free preview endpoints. Turn off to call the paid routes with a sipi_ API key.",
      },
      {
        displayName: "URL",
        name: "url",
        type: "string",
        default: "",
        required: true,
        displayOptions: { show: { operation: ["preflight"] } },
      },
      {
        displayName: "Name",
        name: "name",
        type: "string",
        default: "",
        required: true,
        displayOptions: { show: { operation: ["sanctionsScreen"] } },
      },
      {
        displayName: "VAT Number",
        name: "vat",
        type: "string",
        default: "",
        required: true,
        displayOptions: { show: { operation: ["euVatVerify"] } },
      },
      {
        displayName: "IBAN",
        name: "iban",
        type: "string",
        default: "",
        required: true,
        displayOptions: { show: { operation: ["ibanCheck"] } },
      },
      {
        displayName: "Vendor Domain",
        name: "domain",
        type: "string",
        default: "",
        required: true,
        displayOptions: { show: { operation: ["vendorLegalAudit"] } },
      },
      {
        displayName: "Referrer",
        name: "referrer",
        type: "string",
        default: "",
        description: "Optional partner id sent as X-Sipi-Referral / X-Referrer",
      },
    ],
  };

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const items = this.getInputData();
    const out: INodeExecutionData[] = [];
    let credentials: Record<string, unknown> = {};
    try {
      credentials = await this.getCredentials("sipitenoApi");
    } catch {
      credentials = {};
    }
    const apiKey = String(credentials.apiKey || "").trim();
    const baseUrl = String(credentials.baseUrl || "https://sipiteno.com");

    for (let i = 0; i < items.length; i++) {
      try {
        const operation = asOperation(this.getNodeParameter("operation", i));
        const preview = Boolean(this.getNodeParameter("preview", i, true));
        const referrer = String(this.getNodeParameter("referrer", i, "") || "");
        const valueField =
          operation === "preflight"
            ? "url"
            : operation === "sanctionsScreen"
              ? "name"
              : operation === "euVatVerify"
                ? "vat"
                : operation === "ibanCheck"
                  ? "iban"
                  : "domain";
        const value = String(this.getNodeParameter(valueField, i, "") || "");
        const json = await callSipiteno({
          operation,
          value,
          preview: preview || !apiKey,
          apiKey: apiKey || undefined,
          referrer: referrer || undefined,
          baseUrl,
        });
        out.push({ json, pairedItem: { item: i } });
      } catch (error) {
        if (this.continueOnFail()) {
          out.push({
            json: { error: error instanceof Error ? error.message : String(error) },
            pairedItem: { item: i },
          });
          continue;
        }
        throw error;
      }
    }
    return [out];
  }
}

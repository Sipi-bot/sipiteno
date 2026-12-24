import type { ICredentialType } from "../src/n8n-types.js";

export class SipitenoApi implements ICredentialType {
  name = "sipitenoApi";
  displayName = "Sipiteno API";
  documentationUrl = "https://sipiteno.com/pricing";
  properties = [
    {
      displayName: "API Key",
      name: "apiKey",
      type: "string",
      typeOptions: { password: true },
      default: "",
      description: "Optional sipi_ card-rail key from https://sipiteno.com/pricing. Leave empty to use free preview endpoints.",
    },
    {
      displayName: "Base URL",
      name: "baseUrl",
      type: "string",
      default: "https://sipiteno.com",
    },
  ];
}

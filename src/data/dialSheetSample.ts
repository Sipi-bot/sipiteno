// Five rows from the internal Houston HVAC Monday Dial Sheet built 29 Nov 2026
// (/workspace/sip-224/sample/). Redacted for the public page: company names hidden,
// license-holder surname initial only, last 4 phone digits masked.
export type DialSheetRow = {
  trade: string;
  area: string;
  trigger: string;
  proof: string;
  licenseHolder: string;
  phone: string;
  opener: string;
  callFirst: boolean;
};

export const SAMPLE_ROWS: DialSheetRow[] = [
  {
    "trade": "HVAC",
    "area": "Houston, TX",
    "trigger": "No mobile viewport tag: phones get the shrunken desktop layout (+1 more)",
    "proof": "Company homepage",
    "licenseHolder": "Tomas Z.",
    "phone": "(281) 337-••••",
    "opener": "Hi Tomas, I opened the [Company] site on my phone and it loads as the tiny desktop version. Is the website still bringing you calls, or is most of your work referrals now?",
    "callFirst": true
  },
  {
    "trade": "HVAC",
    "area": "Houston, TX",
    "trigger": "Website footer still says © 2020 (+1 more)",
    "proof": "Company homepage",
    "licenseHolder": "Gordon C.",
    "phone": "(281) 734-••••",
    "opener": "Hi Gordon, I noticed the [Company] website footer still says 2020. Is the site still bringing in calls, or is most of your work word of mouth?",
    "callFirst": true
  },
  {
    "trade": "HVAC",
    "area": "Houston, TX",
    "trigger": "Careers page mentions a CSR role",
    "proof": "Careers page",
    "licenseHolder": "Cecil M.",
    "phone": "(832) 356-••••",
    "opener": "Hi Cecil, I saw [Company] is hiring a CSR. Is that because calls get missed while the techs are out on jobs?",
    "callFirst": false
  },
  {
    "trade": "HVAC",
    "area": "Houston, TX",
    "trigger": "Careers page mentions an office manager role",
    "proof": "Careers page",
    "licenseHolder": "Mark S.",
    "phone": "(281) 201-••••",
    "opener": "Hi Mark, I saw [Company] is hiring an office manager. Is that because calls get missed while the techs are out on jobs?",
    "callFirst": false
  },
  {
    "trade": "HVAC",
    "area": "Houston, TX",
    "trigger": "No online booking and no 24/7 or emergency line on the homepage and 1 linked contact/careers page",
    "proof": "Company homepage",
    "licenseHolder": "John W.",
    "phone": "(832) 967-••••",
    "opener": "Hi John, I was on the [Company] site and couldn't find a way to book a visit online or an after-hours number. When someone's AC dies at 9 pm, where does that call go?",
    "callFirst": false
  }
];

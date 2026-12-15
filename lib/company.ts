// Who runs StaffScout, as shown in the footer and on the Terms and Privacy pages.
// A UK sole trader must show their name and an address where documents can be served.
export const COMPANY = {
  legalName: process.env.COMPANY_LEGAL_NAME || "Swarnim Mandal, trading as StaffScout",
  number: process.env.COMPANY_NUMBER || "",
  address: process.env.COMPANY_ADDRESS || "197 Mcleod Road, London SE2 0BN",
  email: process.env.COMPANY_EMAIL || "",
  updated: "15 December 2026",
};

// How to reach us, for sentences like "Questions: {contact}". Falls back to the postal address
// until a support email is set.
export const contact = () => COMPANY.email || `post to ${COMPANY.address}`;

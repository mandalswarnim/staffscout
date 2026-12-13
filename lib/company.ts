// Who runs StaffScout, as shown on the Terms and Privacy pages. Fill these in before launch.
// A UK limited company must show its registered name, number and registered office address.
export const COMPANY = {
  legalName: process.env.COMPANY_LEGAL_NAME || "StaffScout",
  number: process.env.COMPANY_NUMBER || "",
  address: process.env.COMPANY_ADDRESS || "",
  email: process.env.COMPANY_EMAIL || "hello@staffscout.app",
  updated: "13 December 2026",
};

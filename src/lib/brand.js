// White-label settings: the one place that names the business and its sign-in. To brand a deployment, change the
// values here (and swap components/BrandMark.jsx for the client's mark). Nothing else in the app hard-codes a name.
// The default is a fictional company so the demo and its customer message previews read as intentional.
export const BRAND = Object.freeze({
  companyName: "Harbourline Moving & Delivery",
  productName: "Operations",
  // Stable account name given to password managers; the dashboard signs in with one shared password.
  signInName: "operator",
});

export const COMPANY_NAME = BRAND.companyName;

/**
 * Business identity shown in the footer, on About and on Contact, and used
 * in Organization JSON-LD. Meta reviewers check this against the business
 * verification documents.
 *
 * Fill in legalName, address and phone ONLY with the exact values on the
 * registration documents. Each one renders only when it is filled in.
 * Never invent a legal name, address, CIN or GSTIN.
 */

export type CompanyAddress = {
  street: string;
  locality: string; // city
  region: string; // state
  postalCode: string;
  country: string;
};

export type Company = {
  brand: string;
  operator: string;
  country: string;
  countryCode: string;
  email: string;
  /** Registered legal entity name, exactly as on the documents. Leave empty until confirmed. */
  legalName?: string;
  /** Registered address. Leave undefined until confirmed. */
  address?: CompanyAddress;
  /** Public business phone as displayed, for example "+91 XXXXX XXXXX". Leave empty until confirmed. */
  phone?: string;
  /** Udyam registration number. This is not a GSTIN. */
  udyam?: string;
};

export const company: Company = {
  brand: "Bodhinox Connect",
  operator: "Bodhinox",
  country: "India",
  countryCode: "IN",
  email: "contact@bodhinoxconnect.in",
  // No separate legal name is published; the operator name is used.
  legalName: "",
  address: {
    street: "Boddavalasa, 19-124 Kondaveeti Sanakararao Narasannapeta 1",
    locality: "Narasannapeta",
    region: "Andhra Pradesh",
    postalCode: "532421",
    country: "India",
  },
  phone: "+91 76758 16040",
  udyam: "UDYAM-AP-09-0078130",
};

/** tel: link for the phone number, spaces removed. */
export function phoneHref(phone = company.phone): string {
  return `tel:${(phone ?? "").replace(/\s+/g, "")}`;
}

/** One-line address for display, or null when no address is set. State and PIN are joined with a space. */
export function formatAddress(address = company.address): string | null {
  if (!address) return null;
  const regionPin = [address.region, address.postalCode].filter(Boolean).join(" ");
  return [address.street, address.locality, regionPin, address.country].filter(Boolean).join(", ");
}

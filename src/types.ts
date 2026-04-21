
export interface FormField {
  id: string;
  label: string;
  placeholder?: string;
  type: 'text' | 'number' | 'date' | 'email' | 'textarea' | 'boolean' | 'checkbox-group';
  options?: string[];
  helperText?: string;
  explanation?: string; // Long form explanation for the field
  section: string;
}

export interface FormResponse {
  [fieldId: string]: any;
}

export const FORM_METADATA = {
  title: "Request for Return of Application Fee",
  subtitle: "Minnesota Statute § 504B.173",
  sections: ["Landlord Information", "Your Information", "Compliance Evaluation", "Refund Request", "Contact Details"]
};

export const FORM_FIELDS: FormField[] = [
  {
    id: 'landlordName',
    label: "What is the landlord's name?",
    placeholder: "Landlord or Management Company Name",
    type: 'text',
    section: "Landlord Information"
  },
  {
    id: 'landlordStreet',
    label: "What is the landlord's street address?",
    placeholder: "123 Main St, Suite 400",
    type: 'text',
    section: "Landlord Information"
  },
  {
    id: 'landlordCityStateZip',
    label: "What is the landlord's city, state, and zip code?",
    placeholder: "City, State, Zip",
    type: 'text',
    section: "Landlord Information"
  },
  {
    id: 'applicantName',
    label: "What is your full name?",
    placeholder: "John Doe",
    type: 'text',
    section: "Your Information"
  },
  {
    id: 'propertyAddress',
    label: "What is the street address of the property you applied for?",
    placeholder: "456 Rental Ave, Apt 3B",
    type: 'text',
    section: "Your Information"
  },
  {
    id: 'propertyCityStateZip',
    label: "What is the city, state, and zip code of the property you applied for?",
    type: 'text',
    section: "Your Information"
  },
  {
    id: 'violations_checklist',
    label: "Please describe the violation of Minnesota Statute § 504B.173 you believe occurred.",
    type: 'checkbox-group',
    options: [
      "No unit was available or soon to be available when I applied",
      "Landlord failed to provide written screening criteria before taking fee",
      "Landlord failed to disclose screening service name, address, and phone",
      "Landlord failed to process applications in the order they were received",
      "Landlord took a fee before they had an available unit",
      "Landlord accepted an earlier applicant before screening me",
      "Landlord reached terminal rejection but failed to provide written notice within 14 days",
      "Landlord performed no screening but failed to refund the fee",
      "Landlord denied application for a reason not listed in disclosed criteria",
      "Denial was based on prohibited records (e.g. certain old evictions)",
      "Landlord failed to refund unused portion of the fee",
      "Other"
    ],
    section: "Compliance Evaluation"
  },
  {
    id: 'refundAmount',
    label: "What was the amount of the application fee?",
    placeholder: "0.00",
    type: 'number',
    section: "Refund Request"
  },
  {
    id: 'returnMethod',
    label: "How would you like the fee returned to you?",
    type: 'checkbox-group',
    options: [
      "By Mail",
      "Destroy the payment (if done by check)",
      "Make available to retrieve"
    ],
    section: "Refund Request"
  },
  {
    id: 'applicantPhone',
    label: "What is your phone number?",
    placeholder: "(555) 123-4567",
    type: 'text',
    section: "Contact Details"
  },
  {
    id: 'applicantEmail',
    label: "What is your email address?",
    placeholder: "email@example.com",
    type: 'email',
    section: "Contact Details"
  }
];

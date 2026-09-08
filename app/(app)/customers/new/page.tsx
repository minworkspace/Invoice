import { CreateCustomerForm } from "@/components/CreateCustomerForm";
import { PageHeader } from "@/components/PageHeader";
import { requireCompanyUser } from "@/lib/auth";

export default async function NewCustomerPage() {
  await requireCompanyUser();

  return (
    <>
      <PageHeader title="New customer" eyebrow="Contacts" />
      <CreateCustomerForm />
    </>
  );
}

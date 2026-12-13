import { can } from "@/lib/domain";
import { PageHeader } from "@/components/ui";
import { loadView, type SP } from "../../view";
import { Flash, NoAccess, Section } from "../../parts";
import { ExperimentForm } from "../form";
import { createExperiment } from "../actions";

export const metadata = { title: "New experiment" };

export default async function NewExperiment({ searchParams }: { searchParams: Promise<SP> }) {
  const { sp, session } = await loadView(searchParams);
  if (!can(session.role, "manageWork")) return <NoAccess what="Analysts and admins create experiments." />;
  return (
    <>
      <PageHeader title="New experiment" description="Start from an insight where possible (AI insights → Turn into experiment) so the evidence stays linked." />
      <Flash sp={sp} />
      <Section title="Design"><ExperimentForm action={createExperiment} /></Section>
    </>
  );
}

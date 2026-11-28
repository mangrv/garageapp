import { redirect } from "next/navigation";

// New accounts used to be asked for a personal OpenAI/Anthropic key here. GarageMeet AI is now a
// managed service, so there is nothing to set up: send people straight to their garage.
// The route stays so existing sign-up redirects and old links keep working.
export default function OnboardingPage() {
  redirect("/dashboard?welcome=1");
}

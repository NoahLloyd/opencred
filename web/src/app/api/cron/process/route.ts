import { apiContextFromEnvironment } from "@/lib/contributions/context";
import { handleCronGet } from "@/lib/contributions/handlers";

export const maxDuration = 300;

export async function GET(request: Request) {
  return handleCronGet(request, apiContextFromEnvironment(), process.env.CRON_SECRET);
}

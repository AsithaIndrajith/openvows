import { usePlanner } from "../../lib/context.js";
import { useColl } from "../../lib/hooks.js";

/** Live collections every guest-related page needs. */
export function useGuestData() {
  const { wid } = usePlanner();
  const [guests, lg] = useColl(`weddings/${wid}/guests`, { orderBy: "createdAt" });
  const [parties, lp] = useColl(`weddings/${wid}/parties`, { orderBy: "createdAt" });
  const [invites, li] = useColl(`sites/${wid}/invites`);
  return { guests, parties, invites, loading: lg || lp || li };
}

export function usePlannerData(coll, opts = { orderBy: "createdAt" }) {
  const { wid } = usePlanner();
  return useColl(`weddings/${wid}/${coll}`, opts);
}

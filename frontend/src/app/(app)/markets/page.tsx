import { redirect } from "next/navigation";

/** Markets live inside events now. */
export default function MarketsIndex() {
    redirect("/events");
}

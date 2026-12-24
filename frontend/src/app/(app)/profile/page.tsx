import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { ProfilePanel } from "@/components/session/profile-panel";

export const metadata: Metadata = { title: "Profile" };

export default function ProfilePage() {
    return (
        <div className="mx-auto max-w-lg">
            <PageHeader title="Profile" />
            <ProfilePanel />
        </div>
    );
}

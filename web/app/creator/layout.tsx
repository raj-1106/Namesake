import { ClusterProvider } from "../components/cluster-context";
import { AppClientProvider } from "../lib/client-provider";

// Wallet code is loaded only for the creator routes.
export default function CreatorLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <ClusterProvider>
      <AppClientProvider>{children}</AppClientProvider>
    </ClusterProvider>
  );
}

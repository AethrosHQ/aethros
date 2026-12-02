import Link from "next/link";
import { Panel } from "./ui";
import { UrnSprite } from "./UrnSprite";

export function LaunchingSoon({ what }: { what: string }) {
  return (
    <Panel className="mx-auto flex max-w-xl flex-col items-center gap-6 px-6 py-12 text-center">
      <UrnSprite className="h-32 w-auto animate-float" />
      <p className="label-pixel text-ghost">Launching soon</p>
      <h1 className="text-3xl font-bold">The Urn is still sealed</h1>
      <p className="text-mist-muted">
        {what} opens once the AETHROS contracts are live on Elysium. Follow{" "}
        <a className="text-ghost underline-offset-4 hover:underline" href="https://x.com/aethros">
          @aethros
        </a>{" "}
        for the Genesis wave.
      </p>
      <Link href="/" className="btn-ghost">
        Back to the fields
      </Link>
    </Panel>
  );
}

import Link from "next/link";
import { club } from "@/content/club";

export function SiteFooter() {
  return (
    <footer id="contact" className="mt-auto scroll-mt-8 border-t border-zinc-300 bg-navy text-white">
      <div className="mx-auto grid max-w-5xl gap-8 px-4 py-10 sm:grid-cols-3 sm:px-6">
        <div className="flex flex-col gap-2">
          <p className="font-bold">{club.shortName}</p>
          <p className="text-sm text-white/80">
            {club.fullName}
            <br />
            Also known as {club.alsoKnownAs}
          </p>
        </div>
        <div className="flex flex-col gap-2 text-sm">
          <h2 className="font-semibold">Contact</h2>
          <p className="text-white/80">
            {club.email || club.phone || club.mailingAddress ? (
              <>
                {club.email ? (
                  <>
                    <a href={`mailto:${club.email}`} className="underline underline-offset-2">
                      {club.email}
                    </a>
                    <br />
                  </>
                ) : null}
                {club.phone ? (
                  <>
                    {club.phone}
                    <br />
                  </>
                ) : null}
                {club.mailingAddress}
              </>
            ) : (
              <>
                Club email, phone, and mailing address will be posted here.
                <span className="block text-white/60">To be added.</span>
              </>
            )}
          </p>
        </div>
        <div className="flex flex-col gap-2 text-sm">
          <h2 className="font-semibold">Club info</h2>
          <ul className="flex flex-col gap-1 text-white/80">
            <li>
              Merchandise is sold through {club.merchVendor}
              {club.merchUrl ? (
                <>
                  :{" "}
                  <a href={club.merchUrl} className="underline underline-offset-2">
                    shop here
                  </a>
                </>
              ) : (
                <span className="block text-white/60">Store link to be added.</span>
              )}
            </li>
            <li>Team messages stay on {club.messaging}.</li>
            <li>
              <Link href="/sign-in" className="underline underline-offset-2">
                Parent sign in
              </Link>
            </li>
          </ul>
        </div>
      </div>
      <p className="border-t border-white/15 px-4 py-4 text-center text-xs text-white/60 sm:px-6">
        © {club.shortName} / {club.fullName}
      </p>
    </footer>
  );
}

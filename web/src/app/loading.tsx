/** Shown while a page's content is still on its way during a navigation. */
export default function Loading() {
  return (
    <main className="mx-auto max-w-[1040px] px-6 py-24" aria-busy="true">
      <p role="status" className="text-[14px] text-[#6B6B6B]">
        Loading…
      </p>
    </main>
  );
}

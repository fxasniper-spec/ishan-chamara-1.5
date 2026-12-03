/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export default function App() {
  const search = typeof window !== 'undefined' ? window.location.search : '';
  const portalSrc = `./portal/index.html${search}`;

  return (
    <main className="w-screen h-screen overflow-hidden bg-white">
      <iframe
        title="Ishan Chamara Academic & Exam Portal"
        src={portalSrc}
        className="w-full h-full border-0 block"
      />
    </main>
  );
}

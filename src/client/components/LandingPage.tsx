import { ArrowRight, Check } from 'lucide-react';
import { useState } from 'react';
import { HERO_STUDIO_IMAGE } from '../../shared/seedData.ts';
import type { WorkspaceMode } from '../../shared/types.ts';

interface LandingPageProps {
  onEnterApp: (mode: WorkspaceMode, initialPage?: string) => void;
}

export function LandingPage({ onEnterApp }: LandingPageProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  return (
    <div className="min-h-screen bg-[#FAF8F4] text-[#1E2421]">
      {/* Clean 3-Zone Boutique Top Bar */}
      <header className="sticky top-0 z-30 bg-[#FAF8F4]/95 backdrop-blur-sm border-b border-[#E7E2D8]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-editorial text-2xl font-semibold tracking-tight text-[#1E2421] whitespace-nowrap shrink-0"
          >
            Kora
          </a>

          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-[#1E2421]/70">
            <a
              href="#example"
              className="hover:text-[#1E2421] transition-colors whitespace-nowrap shrink-0"
            >
              Example
            </a>
            <a
              href="#steps"
              className="hover:text-[#1E2421] transition-colors whitespace-nowrap shrink-0"
            >
              How it works
            </a>
            <button
              type="button"
              onClick={() => onEnterApp('sample', 'dashboard')}
              className="hover:text-[#1E2421] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Demo Store
            </button>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => onEnterApp('sample', 'analyze')}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#1B6B63] hover:bg-[#14534D] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Open Kora
            </button>
          </div>
        </div>
      </header>

      {/* Section 1: Airy Warm Boutique Hero */}
      <section id="top" className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-16 lg:pt-20 lg:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-semibold text-[#B68D58] tracking-wide mb-4">
              English · සිංහල · Singlish · தமிழ்
            </p>
            <h1 className="font-editorial text-4xl sm:text-5xl lg:text-[3.75rem] leading-[1.06] font-semibold text-[#1E2421] tracking-tight mb-5">
              Turn messy chats into clear orders.
            </h1>
            <p className="text-base text-[#1E2421]/70 leading-relaxed max-w-md mb-8">
              Drop in WhatsApp messages, voice notes, photos, or bank slips. Kora catches size edits, missing addresses, and slip mismatches before you pack.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onEnterApp('sample', 'analyze')}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#1B6B63] hover:bg-[#14534D] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Check an Order
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onEnterApp('live', 'dashboard')}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-[#1E2421] bg-white border border-[#E7E2D8] hover:border-[#1B6B63] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Start My Store
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 flex">
            <div className="relative w-full rounded-2xl overflow-hidden border border-[#E7E2D8] bg-[#F2EFE9] min-h-[300px] lg:min-h-[440px]">
              {!heroImgFailed ? (
                <img
                  src={HERO_STUDIO_IMAGE}
                  alt="Boutique studio desk with folded linen garments and parcel packaging"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#F2EFE9] to-[#E7E2D8] p-10">
                  <p className="font-editorial text-3xl text-[#1E2421]">Kora</p>
                </div>
              )}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#1E2421]/80 via-[#1E2421]/35 to-transparent p-6 text-white">
                <p className="text-sm font-medium">
                  Made for clothing shops, Instagram sellers, home bakeries, and wholesalers.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Clean Visual Before & After */}
      <section id="example" className="bg-white border-y border-[#E7E2D8] py-16 lg:py-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-10">
            <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-[#1E2421]">
              Every edit tracked automatically.
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-6 bg-[#FAF8F4] border border-[#E7E2D8] rounded-2xl divide-y divide-[#E7E2D8]">
              <div className="p-4 flex gap-4">
                <span className="font-mono text-xs text-[#1B6B63] tabular-nums shrink-0 pt-0.5">
                  10:15 AM
                </span>
                <p className="text-sm text-[#1E2421]">
                  &ldquo;Black linen top Medium 2 units. Send to Kurunegala.&rdquo;
                </p>
              </div>
              <div className="p-4 flex gap-4">
                <span className="font-mono text-xs text-[#1B6B63] tabular-nums shrink-0 pt-0.5">
                  10:24 AM
                </span>
                <p className="text-sm text-[#1E2421]">
                  &ldquo;Podi change ekak — change one unit to Large please.&rdquo;
                </p>
              </div>
              <div className="p-4 flex gap-4">
                <span className="font-mono text-xs text-[#1B6B63] tabular-nums shrink-0 pt-0.5">
                  10:32 AM
                </span>
                <p className="text-sm text-[#1E2421]">
                  &ldquo;Kurunegala nemei, Malabe walata ewanna.&rdquo;
                </p>
              </div>
            </div>

            <div className="lg:col-span-6 bg-white border border-[#E7E2D8] rounded-2xl p-6 space-y-4">
              <div className="divide-y divide-[#E7E2D8]">
                <div className="pb-3 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-semibold text-[#1E2421]">Colombo Linen Top · Black · M</p>
                    <p className="text-xs text-[#1E2421]/55">1 unit</p>
                  </div>
                  <span className="font-mono text-sm font-medium text-[#1E2421] tabular-nums">
                    LKR 3,850
                  </span>
                </div>
                <div className="py-3 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-semibold text-[#1E2421]">Colombo Linen Top · Black · L</p>
                    <p className="text-xs text-[#1E2421]/55">1 unit · updated at 10:24 AM</p>
                  </div>
                  <span className="font-mono text-sm font-medium text-[#1E2421] tabular-nums">
                    LKR 3,850
                  </span>
                </div>
              </div>

              <div className="pt-2 border-t border-[#E7E2D8] flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[#1E2421]/70">
                  City: <strong className="text-[#1E2421]">Malabe</strong> (was Kurunegala)
                </span>
                <span className="font-semibold text-[#B45309]">Street address needed</span>
              </div>

              <button
                type="button"
                onClick={() => onEnterApp('sample', 'order-detail')}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1B6B63] hover:text-[#14534D] cursor-pointer pt-1"
              >
                Open this sample order
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: Clean 3-Step Strip */}
      <section id="steps" className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white border border-[#E7E2D8] rounded-2xl p-6 space-y-2">
            <span className="font-mono text-xs text-[#B68D58] font-medium">01.</span>
            <h3 className="text-base font-semibold text-[#1E2421]">Drop the chat</h3>
            <p className="text-sm text-[#1E2421]/65 leading-relaxed">
              Paste WhatsApp messages or add voice notes, screenshots, photos, and bank slips.
            </p>
          </div>

          <div className="bg-white border border-[#E7E2D8] rounded-2xl p-6 space-y-2">
            <span className="font-mono text-xs text-[#B68D58] font-medium">02.</span>
            <h3 className="text-base font-semibold text-[#1E2421]">Spot mistakes fast</h3>
            <p className="text-sm text-[#1E2421]/65 leading-relaxed">
              See size edits, low stock, missing street addresses, and bank slip differences in one place.
            </p>
          </div>

          <div className="bg-white border border-[#E7E2D8] rounded-2xl p-6 space-y-2">
            <span className="font-mono text-xs text-[#B68D58] font-medium">03.</span>
            <h3 className="text-base font-semibold text-[#1E2421]">Reply &amp; confirm</h3>
            <p className="text-sm text-[#1E2421]/65 leading-relaxed">
              Copy a polite Singlish, Sinhala, English, or Tamil reply and confirm the final order.
            </p>
          </div>
        </div>

        <div className="mt-12 bg-[#1B6B63] text-white rounded-2xl p-8 sm:p-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <h2 className="font-editorial text-3xl font-semibold">
              Ready for calmer order days?
            </h2>
            <p className="text-sm text-white/80 mt-1 flex items-center gap-2">
              <Check className="w-4 h-4 text-[#E7D3B4]" />
              Try the Demo Store or start fresh with your own products.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onEnterApp('sample', 'dashboard')}
            className="px-6 py-3 text-sm font-semibold text-[#1E2421] bg-[#FAF8F4] hover:bg-white rounded-lg transition-colors whitespace-nowrap cursor-pointer shrink-0"
          >
            Enter Demo Store
          </button>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-[#E7E2D8] py-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-sm text-[#1E2421]/60">
          <div>
            <span className="font-editorial text-lg font-semibold text-[#1E2421]">Kora</span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span>Every chat, one clear order.</span>
          </div>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => onEnterApp('sample', 'dashboard')}
              className="hover:text-[#1E2421] cursor-pointer"
            >
              Demo Store
            </button>
            <button
              type="button"
              onClick={() => onEnterApp('live', 'dashboard')}
              className="hover:text-[#1E2421] cursor-pointer"
            >
              My Store
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

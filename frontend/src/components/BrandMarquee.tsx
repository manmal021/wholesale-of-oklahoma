import React from 'react';

interface MarqueeItem {
  src: string;
  alt: string;
  label: string;
  inventoryId: string;
}

// Row 1 — scrolls left
const ROW_1: MarqueeItem[] = [
  { src: '/products/vozol-50k.png', alt: 'VOZOL 50K disposable vape wholesale', label: 'VOZOL 50K', inventoryId: 'vozol-50k' },
  { src: '/products/geekbar-60k.png', alt: 'Geek Bar 60K disposable vape wholesale', label: 'Geek Bar 60K', inventoryId: 'geekbar-60k' },
  { src: '/products/geekbar-25k.png', alt: 'Geek Bar 25K disposable vape', label: 'Geek Bar 25K', inventoryId: 'geekbar-25k' },
  { src: '/products/geekbar-15k.png', alt: 'Geek Bar 15K disposable vape', label: 'Geek Bar 15K', inventoryId: 'geekbar-15k' },
  { src: '/products/foger-30k.jpg', alt: 'Foger 30K swappable pod system wholesale', label: 'Foger 30K', inventoryId: 'foger-30k' },
  { src: '/products/raz-25k.png', alt: 'RAZ 25K HD display disposable vape', label: 'RAZ 25K', inventoryId: 'raz-25k' },
  { src: '/products/raz-pod.png', alt: 'RAZ refillable pod system', label: 'RAZ Pod', inventoryId: 'raz-pod' },
  { src: '/products/raw-classic-king-size-box.png', alt: 'RAW Classic King Size rolling papers', label: 'RAW Papers', inventoryId: 'raw-classic-king-size-box' },
];

// Row 2 — scrolls right
const ROW_2: MarqueeItem[] = [
  { src: '/products/thca-diamond-prerolls.png', alt: 'THCA Diamond Prerolls wholesale', label: 'THCA Diamond', inventoryId: 'thca-diamond-prerolls' },
  { src: '/products/delta-live-resin-disposable-2g.png', alt: 'Delta Live Resin 2G disposable', label: 'Delta Live Resin', inventoryId: 'delta-live-resin-disposable-2g' },
  { src: '/products/vaporesso-xros-4.png', alt: 'Vaporesso XROS 4 refillable pod system', label: 'Vaporesso XROS 4', inventoryId: 'vaporesso-xros-4' },
  { src: '/products/geekbar-kit.png', alt: 'Geek Bar kit hardware wholesale', label: 'Geek Bar Kit', inventoryId: 'geekbar-kit' },
  { src: '/products/geekbar-pod.png', alt: 'Geek Bar refillable pod', label: 'Geek Bar Pod', inventoryId: 'geekbar-pod' },
  { src: '/products/king-palm-cones-display.png', alt: 'King Palm natural leaf cones display', label: 'King Palm', inventoryId: 'king-palm-cones-display' },
  { src: '/products/cbd-relax-gummies-1000mg.png', alt: 'CBD Relax Gummies 1000mg wholesale', label: 'CBD Gummies', inventoryId: 'cbd-relax-gummies-1000mg' },
  { src: '/products/eyce-silicone-beaker.png', alt: 'Eyce silicone beaker water pipe', label: 'Eyce Silicone', inventoryId: 'eyce-silicone-beaker' },
  { src: '/products/coastal-clouds-60ml.png', alt: 'Coastal Clouds 60ml e-liquid wholesale', label: 'Coastal Clouds', inventoryId: 'coastal-clouds-60ml' },
];

function openProduct(item: MarqueeItem) {
  window.dispatchEvent(new CustomEvent('open-product-modal', { detail: item.inventoryId }));
  window.history.pushState({}, '', `/products/${item.inventoryId}`);
}

function MarqueeCard({ item, duplicate }: { item: MarqueeItem; duplicate: boolean }) {
  return (
    <div
      className="brand-marquee-card"
      role={duplicate ? undefined : 'button'}
      tabIndex={duplicate ? -1 : 0}
      aria-hidden={duplicate || undefined}
      aria-label={duplicate ? undefined : `View specs for ${item.label}`}
      onClick={() => openProduct(item)}
      onKeyDown={(event) => {
        if (!duplicate && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          openProduct(item);
        }
      }}
    >
      <div className="brand-marquee-img-wrap">
        <img
          src={item.src}
          alt={item.alt}
          width="96"
          height="96"
          loading="lazy"
          decoding="async"
          draggable={false}
        />
        <div className="brand-marquee-specs-overlay">
          <span>View Specs</span>
        </div>
      </div>
      <span className="brand-marquee-label">{item.label}</span>
    </div>
  );
}

function MarqueeRow({
  items,
  direction = 'left',
  speed = 40,
}: {
  items: MarqueeItem[];
  direction?: 'left' | 'right';
  speed?: number;
}) {
  // Duplicate items for seamless looping
  const doubled = [...items, ...items];
  const animClass = direction === 'left' ? 'brand-marquee-track-left' : 'brand-marquee-track-right';
  const style = { '--marquee-speed': `${speed}s` } as React.CSSProperties;

  return (
    <div className="brand-marquee-row">
      <div className={`brand-marquee-track ${animClass}`} style={style}>
        {doubled.map((item, i) => (
          <MarqueeCard key={`${item.label}-${i}`} item={item} duplicate={i >= items.length} />
        ))}
      </div>
    </div>
  );
}

export default function BrandMarquee() {
  return (
    <section
      id="brand-marquee"
      aria-label="Featured brands we carry"
      className="brand-marquee-section"
    >
      {/* Dual marquee rows */}
      <div className="brand-marquee-rows">
        {/* Fade masks on left & right edges */}
        <div className="brand-marquee-fade-left"  aria-hidden="true" />
        <div className="brand-marquee-fade-right" aria-hidden="true" />

        <MarqueeRow items={ROW_1} direction="left"  speed={38} />
        <MarqueeRow items={ROW_2} direction="right" speed={44} />
      </div>
    </section>
  );
}


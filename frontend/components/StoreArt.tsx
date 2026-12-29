export function CartIcon() {
  return (
    <svg className="cart-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 4h2l2.1 11.1a2 2 0 0 0 2 1.6h8.7a2 2 0 0 0 1.9-1.4L22 8H6" />
      <circle cx="10" cy="20" r="1" />
      <circle cx="18" cy="20" r="1" />
    </svg>
  );
}

export function DeliveryIcon() {
  return (
    <svg className="delivery-icon" viewBox="0 0 32 22" aria-hidden="true">
      <path d="M6 3h15v13h-5m-6 0H6V3m15 3h5l4 5v5h-3m-6 0h1M3 7h5m-6 4h5m-6 4h3" />
      <circle cx="13" cy="16.5" r="2.5" />
      <circle cx="24.5" cy="16.5" r="2.5" />
    </svg>
  );
}

export function OliveSprig({ className }: { className: string }) {
  return <img className={className} src="/shopflow-olive-sprig.webp" alt="" decoding="async" />;
}

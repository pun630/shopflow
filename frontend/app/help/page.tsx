import type { Metadata } from "next";
import Link from "next/link";
import { OliveSprig } from "../../components/StoreArt";

export const metadata: Metadata = { title: "Help" };

const questions = [
  {
    question: "How do I add or change something in my cart?",
    answer: "Select the cart button on a product card. After you add it, use the minus and plus controls on that card to adjust the quantity. You can also make changes from your cart page.",
  },
  {
    question: "Do I need an account to place an order?",
    answer: "Yes. Sign in or create an account before placing an order. If you start from your cart, you can return to it after signing in.",
  },
  {
    question: "Where can I follow an order?",
    answer: "Open Orders after signing in to see your order history and its latest status.",
  },
  {
    question: "Does checkout collect payment?",
    answer: "This ShopFlow demo records orders so you can try the shopping flow. It does not collect payment details or charge a card.",
  },
];

export default function HelpPage() {
  return (
    <section className="help-page" aria-labelledby="help-heading">
      <div className="help-intro">
        <OliveSprig className="help-sprig" />
        <p className="eyebrow">A little help</p>
        <h1 className="page-title" id="help-heading">Questions, answered.</h1>
        <p>Find a quick answer about products, your cart, and orders.</p>
        <Link className="shop-text-link" href="/shop">Back to the collection <span aria-hidden="true">↗</span></Link>
      </div>
      <div className="help-questions">
        {questions.map(({ question, answer }) => (
          <details className="help-question" key={question}>
            <summary>{question}<span aria-hidden="true">+</span></summary>
            <p>{answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

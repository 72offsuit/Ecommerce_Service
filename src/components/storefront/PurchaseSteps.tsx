import styles from "./flow.module.css";

const steps = [
  { id: "cart", label: "장바구니" },
  { id: "checkout", label: "주문 확인" },
  { id: "complete", label: "주문 완료" },
] as const;

export default function PurchaseSteps({ current }: { current: typeof steps[number]["id"] }) {
  const currentIndex = steps.findIndex((step) => step.id === current);

  return (
    <ol className={styles.steps} aria-label="구매 진행 단계">
      {steps.map((step, index) => (
        <li
          key={step.id}
          aria-current={step.id === current ? "step" : undefined}
          data-state={index < currentIndex ? "complete" : index === currentIndex ? "current" : "upcoming"}
        >
          <span className={styles.stepNumber} aria-hidden="true">{index + 1}</span>
          {step.label}
        </li>
      ))}
    </ol>
  );
}

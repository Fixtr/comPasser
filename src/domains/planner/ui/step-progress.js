import { t } from '../../../utils/i18n.js';

// The planner is seven steps: country, city and places on /destination, then dates and style
// (/preference/1 and /2), the details form and the review on /plan. The counter shows 4 to 7, and
// the bar is drawn from the same count, so the two cannot disagree.
export const PLANNER_STEPS = 7;

export const stepProgressStyles = `
        /* 진도 표시. 예전에는 보라 그라디언트 알약이었다. */
        .progress-track {
          max-width: 200px;
          height: 4px;
          margin: 0 auto 1.25rem;
          background: var(--cp-sunken);
          /* 투명 테두리: 막대 높이는 그대로 두고 고대비 모드의 윤곽만 남긴다. */
          border: var(--cp-hair) solid transparent;
          border-radius: var(--cp-pill);
          overflow: hidden;
        }

        .progress-fill {
          height: 100%;
          background: var(--cp-brand);
          transition: width 0.25s linear;
        }

        /* 막대 아래 한 줄: "6/7 · 상세 설정". 숫자만 있던 테두리 배지는 막대를 되풀이했다. div 라 스타일 화면의 .preference-header p 가 닿지 않는다. */
        .step-label {
          margin: 0 0 1rem;
          color: var(--cp-muted);
          font-size: var(--cp-label-size);
          font-weight: 600;
        }
        .step-progress { text-align: center; }
`;

const width = step => `${(step * 100 / PLANNER_STEPS).toFixed(2)}%`;
const STEP_NAMES = { 4: 'flowTravelDate', 5: 'flowStyle', 6: 'stepDetails', 7: 'stepReview' };
// The name keeps data-i18n so each view's applyTranslations switches it with the language.
const label = step => `${step}/${PLANNER_STEPS} · <span data-i18n="${STEP_NAMES[step]}">${t(STEP_NAMES[step])}</span>`;

export const stepProgressHtml = step => `<div class="step-progress"><div class="progress-track"><div class="progress-fill" style="width: ${width(step)};"></div></div><div class="step-label">${label(step)}</div></div>`;

export function setStepProgress(fill, stepLabel, step) {
  if (fill) fill.style.width = width(step);
  if (stepLabel) stepLabel.innerHTML = label(step);
}

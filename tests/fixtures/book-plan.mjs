// Synthetic spoken plan for isolated gate and route tests.
// In: optional spoken beats and a partial Studio state
// Out: a plan with deterministic decisions for every discovered book
import Planning from '../../kit/book-gates/planning.cjs';
export function bookPlan(beats = [
  {n:1,start:0,end:1,said:'Why three cameras?',fires:[{id:'entrance:rise',say:'three cameras'}]},
  {n:2,start:1,end:2.5,said:'One camera saves time.',fires:[]}
], state = {}) {
  const plan = {beats};
  Planning.compose(plan,state);
  return plan;
}

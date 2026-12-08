// Adapt the generic MCP render call to the current Studio storyboard.
// In: tool arguments, open session and the Studio request function.
// Out: render task returned by the same approval-checked route as the page.
import Exports from '../exports.cjs';

export async function renderApproved(args,session,post) {
  const allowed = ['name','rebuild','export'];
  if ((args.name && args.name !== session.job) || Object.keys(args).some(key => !allowed.includes(key))) {
    throw new Error('Apply changes to the open job and show its storyboard before rendering.');
  }
  if (args.export) {
    const {names,bad} = Exports.parseList(args.export);
    const approved = [session.export,...(session.sizes || [])];
    if (bad.length || names.some(n => !approved.includes(n))) throw new Error('Set the requested export sizes on the storyboard before approving it.');
  }
  const result = await post(args,'/api/render',{by:'agent'});
  return {task:result.task};
}

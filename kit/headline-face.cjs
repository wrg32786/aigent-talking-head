// Choose the supporting headline face and check the letter axes during its entrance.
// In: measured title roles, display and support fonts, and recorded glyph transforms.
// Out: the support font, allowed entrance shear and a row for the frame judge.
(function(root,make){if(typeof module==='object' && module.exports) module.exports=make(); else root.HeadlineFace=make();})(this,()=>{
  const support=(hero,sub,roles)=>roles?.supportFace && sub ? sub : hero;
  const upright=(roles,text)=>roles?.caps?.includes('hero') && !roles.entranceShear && /\p{Lu}/u.test(text) && !/\p{Ll}/u.test(text);
  function shear([a,b,c,d]){
    const area=Math.abs(a*d-b*c);
    return area>.0001 ? Math.abs(a*c+b*d)/area : 0;
  }
  function fault(q,roles,accent){
    if(q.kind!=='title' || q.exiting || (accent && q.font===accent) || !upright(roles,q.w)) return false;
    return (q.d||[]).some(d=>d.m && shear(d.m)>.045);
  }
  const row=shown=>({id:'upright headline entrances',ok:shown.headlineShear ? !shown.headlineShear.length : null,at:shown.headlineShear||[],fix:'Keep the measured letter axes through the title entrance.'});
  return {support,upright,shear,fault,row};
});

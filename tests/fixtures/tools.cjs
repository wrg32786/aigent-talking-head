// A part of a test that is left out because a tool, a fixture or a reader does not work here. In the check job that is normal and it is said.
// Under kit/check-tools.mjs (CHECK_TOOLS=1), on a machine that has every tool, it is a failure.
exports.left = why => { if (process.env.CHECK_TOOLS === '1') throw new Error('left out where every tool is installed: ' + why); console.log('skip: ' + why); return 'skip'; };

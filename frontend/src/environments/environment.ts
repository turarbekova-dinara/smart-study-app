// Production settings (used by `ng build`, e.g. on Vercel).
//
// demoMode: true  -> no server needed. Every account and all data live in the
//                    visitor's own browser (localStorage). Good for a free Vercel demo.
// demoMode: false -> talk to the real Django backend at apiUrl
//                    (e.g. https://smart-study-api.up.railway.app/api). See DEPLOY.md.
export const environment = {
  production: true,
  demoMode: true,
  apiUrl: '/api',
  showDemoLogin: true,
};

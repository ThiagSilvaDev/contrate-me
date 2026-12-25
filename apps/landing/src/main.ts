import './fonts.css';
import './page.css';
import { handleInviteForms } from './behavior/invite-form.js';
import { animateResumeSwitch } from './behavior/resume-switch.js';

// The page works as HTML and CSS alone, except for the forms.
handleInviteForms(document.querySelectorAll<HTMLFormElement>('[data-invite-form]'));
document.querySelectorAll<HTMLElement>('[data-resume-demo]').forEach(animateResumeSwitch);

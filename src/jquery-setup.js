// jQuery must be on `window` BEFORE Fomantic UI's script evaluates, since
// Fomantic attaches its plugins ($.fn.checkbox, etc.) to the global jQuery.
// This lives in its own module so it is fully evaluated before vendor.js
// imports Fomantic (ES module dependencies evaluate in import order).
import $ from 'jquery';

window.$ = window.jQuery = $;

export default $;

// Runs before first paint: marks JS on, and "still" when motion should stay off (reduced motion, data saver, phones).
(function () {
  var d = document.documentElement, m = window.matchMedia;
  d.classList.add("js");
  var still = m("(prefers-reduced-motion: reduce)").matches || (navigator.connection && navigator.connection.saveData) || m("(max-width: 760px)").matches || m("(pointer: coarse)").matches;
  if (still) d.classList.add("still");
})();

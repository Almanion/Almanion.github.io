// Only the hosted version participates in the site's seasonal favicon.
const favicon='<link rel="icon" href="../favicons/favicon.svg?v=20261214-stories" type="image/svg+xml"><script defer src="../favicon-theme.js?v=20261214-stories"></script>';
exports.published=html=>html.toString().replace(/\r\n/g,'\n').replace('<title>',favicon+'<title>');

import dashboard from './views/dashboard.vue';
import gear from './views/gear.vue';
import pack from './views/pack.vue';
import profileEdit from './views/profile-edit.vue';
import follow from './views/follow.vue';
import notifications from './views/notifications.vue';
import leaderboard from './views/leaderboard.vue';
import printList from './views/print.vue';
import report from './views/report.vue';
import staffTickets from './views/staff-tickets.vue';
import home from './views/home.vue';
import explore from './views/explore.vue';
import ownerCatalog from './views/owner-catalog.vue';
import ownerKits from './views/owner-kits.vue';
import ownerBlog from './views/owner-blog.vue';
import signin from './views/signin.vue';
import register from './views/register.vue';
import forgotPassword from './views/forgot-password.vue';
import resetPassword from './views/reset-password.vue';
import moderation from './views/moderation.vue';
import trips from './views/trips.vue';
import tripEdit from './views/trip-edit.vue';
import developers from './views/developers.vue';
import supporter from './views/supporter.vue';
import ownerRevenue from './views/owner-revenue.vue';
import ownerTrails from './views/owner-trails.vue';
import ownerBrands from './views/owner-brands.vue';
import ownerTeam from './views/owner-team.vue';
import ownerActivity from './views/owner-activity.vue';
import ownerMembers from './views/owner-members.vue';
import start from './views/start.vue';

export default [
    { path: '/', component: dashboard },
    { path: '/gear', component: gear },
    { path: '/pack', component: pack },
    { path: '/plan/:owner/:listId', component: dashboard },
    { path: '/profile', component: profileEdit },
    { path: '/notifications', component: notifications },
    { path: '/follow', component: follow },
    { path: '/leaderboard', component: leaderboard },
    { path: '/print', component: printList },
    { path: '/report', component: report },
    { path: '/staff/tickets', component: staffTickets },
    { path: '/welcome', component: home },
    { path: '/kits', component: explore },
    { path: '/owner/catalog', component: ownerCatalog },
    { path: '/owner/kits', component: ownerKits },
    { path: '/owner/blog', component: ownerBlog },
    // The editor (and Tiptap) loads only when someone writes.
    { path: '/owner/blog/:id', component: () => import('./views/owner-blog-edit.vue') },
    { path: '/signin', component: signin },
    { path: '/signin/reset-password', component: signin },
    { path: '/signin/forgot-username', component: signin },
    { path: '/register', component: register },
    { path: '/start', component: start },
    { path: '/forgot-password', component: forgotPassword },
    { path: '/reset-password/:token', component: resetPassword },
    { path: '/moderation', component: moderation },
    { path: '/trips', component: trips },
    { path: '/trips/:id', component: tripEdit },
    { path: '/developers', component: developers },
    { path: '/supporter', component: supporter },
    { path: '/owner/revenue', component: ownerRevenue },
    { path: '/owner/trails', component: ownerTrails },
    { path: '/owner/brands', component: ownerBrands },
    { path: '/owner/team', component: ownerTeam },
    { path: '/owner/activity', component: ownerActivity },
    { path: '/owner/members', component: ownerMembers },
    { path: '/:pathMatch(.*)*', component: dashboard },
];

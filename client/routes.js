import dashboard from './views/dashboard.vue';
import gear from './views/gear.vue';
import pack from './views/pack.vue';
import profileEdit from './views/profile-edit.vue';
import follow from './views/follow.vue';
import notifications from './views/notifications.vue';
import leaderboard from './views/leaderboard.vue';
import printList from './views/print.vue';
import report from './views/report.vue';
import home from './views/home.vue';
import explore from './views/explore.vue';
import signin from './views/signin.vue';
import register from './views/register.vue';
import forgotPassword from './views/forgot-password.vue';
import resetPassword from './views/reset-password.vue';
import trips from './views/trips.vue';
import tripEdit from './views/trip-edit.vue';
import developers from './views/developers.vue';
import supporter from './views/supporter.vue';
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
    { path: '/staff/tickets', component: () => import('./views/staff-tickets.vue') },
    { path: '/welcome', component: home },
    { path: '/kits', component: explore },
    // The owner's and staff's screens load when they're opened, so members'
    // phones never download them. Screens that must work offline stay above.
    { path: '/owner/catalog', component: () => import('./views/owner-catalog.vue') },
    { path: '/owner/kits', component: () => import('./views/owner-kits.vue') },
    { path: '/owner/blog', component: () => import('./views/owner-blog.vue') },
    // The editor (and Tiptap) loads only when someone writes.
    { path: '/owner/blog/:id', component: () => import('./views/owner-blog-edit.vue') },
    { path: '/signin', component: signin },
    { path: '/signin/reset-password', component: signin },
    { path: '/signin/forgot-username', component: signin },
    { path: '/register', component: register },
    { path: '/start', component: start },
    { path: '/forgot-password', component: forgotPassword },
    { path: '/reset-password/:token', component: resetPassword },
    { path: '/moderation', component: () => import('./views/moderation.vue') },
    { path: '/trips', component: trips },
    { path: '/trips/:id', component: tripEdit },
    { path: '/developers', component: developers },
    { path: '/supporter', component: supporter },
    { path: '/owner/revenue', component: () => import('./views/owner-revenue.vue') },
    { path: '/owner/trails', component: () => import('./views/owner-trails.vue') },
    { path: '/owner/brands', component: () => import('./views/owner-brands.vue') },
    { path: '/owner/team', component: () => import('./views/owner-team.vue') },
    { path: '/owner/activity', component: () => import('./views/owner-activity.vue') },
    { path: '/owner/members', component: () => import('./views/owner-members.vue') },
    { path: '/:pathMatch(.*)*', component: dashboard },
];

import knex from './db.js';
import { deleteUserImages } from './images.js';
import { forgetUserPages } from './page-cache.js';
import { cancelSubscriptionsFor } from './stripe.js';


/**
 * Erase one account: its share links, its row, and its uploaded images.
 *
 * Shared by the user-facing /delete-account endpoint and the operator script,
 * so a deletion done on someone's behalf is the same deletion they would have
 * performed themselves -- including the parts that are easy to forget by hand,
 * like the FK ordering and the image directory, whose name is a hash of the
 * user_id rather than anything you could spot in the filesystem.
 *
 * A paid Supporter plan is cancelled at Stripe first. If that fails this
 * throws (err.billing is true) and nothing is deleted.
 *
 * Returns { cancelledSubscriptions, removedImages, imageError }. Image cleanup is best effort and
 * reported rather than thrown: the account is already gone by then, and files
 * left behind are recoverable in a way that failing the caller is not.
 */
async function deleteUserAccount(user) {
    let cancelledSubscriptions;
    try {
        cancelledSubscriptions = await cancelSubscriptionsFor(user);
    } catch (err) {
        err.billing = true;
        throw err;
    }

    // list rows FK-reference the user, so they must go first (same transaction)
    await knex.transaction(async (trx) => {
        await trx('list').where({ user_id: user.user_id }).del();
        // Their comments on other people's lists become "deleted"
        // placeholders (author unset by the FK), so replies to them stay.
        await trx('comments').where({ author_id: user.user_id })
            .update({ deleted_at: trx.fn.now(), body: '', item_name: '' });
        await trx('users').where({ user_id: user.user_id }).del();
    });

    // After the commit, so a rolled-back delete never destroys photos.
    try {
        forgetUserPages(user.user_id);
        return { cancelledSubscriptions, removedImages: deleteUserImages(user.user_id) };
    } catch (err) {
        return { cancelledSubscriptions, removedImages: 0, imageError: err };
    }
}

/**
 * Release the connection pool. The server never calls this -- it is here so a
 * one-shot script can exit instead of hanging on an idle pool.
 */
async function closeAccountsDb() {
    await knex.destroy();
}

export { deleteUserAccount, closeAccountsDb };

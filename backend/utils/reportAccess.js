import UserQuiz from "../models/User.js";
import Report from "../models/Report.js";
import WrittenTestReport from "../models/WrittenTestReport.js";

// Older reports only have a name. They count as someone's own only if they were
// saved while no other account had that name.
export const ownReports = async (account) => {
    const namesake = await UserQuiz.findOne({ name: account.name, _id: { $ne: account._id } }).sort({ _id: 1 }).select("_id");
    const saved = { $gte: account._id, ...(namesake && { $lt: namesake._id }) };

    return { $or: [{ user: account._id }, { user: null, username: account.name, _id: saved }] };
};

const signedInReports = async (user) => {
    const account = await UserQuiz.findById(user.id).select("name");
    return account ? ownReports(account) : { _id: null };
};

export const reportFilter = async (user, username) => {
    if (user.role !== "admin") return signedInReports(user);
    return username ? { username } : {};
};

export const canAccessReport = async (user, report, Model) =>
    user.role === "admin" || Boolean(await Model.findOne({ $and: [{ _id: report._id }, await signedInReports(user)] }).select("_id"));

export const nameHasOldReports = async (username) => {
    const matches = await Promise.all([Report, WrittenTestReport].map((Model) => Model.exists({ username, user: null })));
    return matches.some(Boolean);
};

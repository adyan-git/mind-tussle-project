import dns from "dns";
import { createInterface } from "readline/promises";
import { Writable } from "stream";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import UserQuiz from "../models/User.js";
import { registerSchema } from "../middleware/validation.js";

const silent = new Writable({ write: (chunk, encoding, done) => done() });

const ask = async (question) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const answer = await rl.question(question);
    rl.close();
    return answer.trim();
};

const askHidden = async (question) => {
    process.stdout.write(question);
    const rl = createInterface({ input: process.stdin, output: silent, terminal: true });
    const answer = await rl.question("");
    rl.close();
    process.stdout.write("\n");
    return answer;
};

const createAdmin = async () => {
    const uri = (process.env.ADMIN_DB_URI || await askHidden("MongoDB URI (nothing shows as you paste): ")).trim();

    // Some local networks refuse the SRV lookups Atlas needs.
    dns.setServers([...dns.getServers(), "8.8.8.8", "1.1.1.1"]);
    await mongoose.connect(uri, { autoIndex: false, autoCreate: false });
    console.log(`Connected to database "${mongoose.connection.name}"`);

    if (await UserQuiz.exists({ role: "admin" })) {
        throw new Error("An admin already exists. Ask them to change the user's role instead.");
    }

    const name = await ask("Admin name: ");
    const email = (await ask("Admin email: ")).toLowerCase();
    if (await UserQuiz.exists({ email })) {
        throw new Error("That email already has an account. Use a different one.");
    }

    const password = await askHidden("Password (nothing shows as you type, 8+ characters): ");
    const { error } = registerSchema.validate({ name, email, password });
    if (error) throw new Error(error.details[0].message);
    if (password !== await askHidden("Repeat password (nothing shows as you type): ")) {
        throw new Error("Passwords do not match.");
    }

    const hash = await bcrypt.hash(password, await bcrypt.genSalt(12));
    await UserQuiz.create({ name, email, password: hash, role: "admin" });
    console.log(`Admin account created for ${email}`);
};

try {
    await createAdmin();
} catch (error) {
    // Mongo includes the full URI, credentials and all, when it can't parse it.
    console.error(`No admin created: ${error.message.replace(/\/\/.*@/, "//<hidden>@")}`);
    process.exitCode = 1;
} finally {
    await mongoose.disconnect();
}

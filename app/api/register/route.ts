import bcrypt from "bcryptjs";
import { z } from "zod";
import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getAge } from "@/lib/age";
import { isPossiblePhoneNumber } from "libphonenumber-js";
import { createHash, randomBytes } from "node:crypto";
import { sendWelcomeVerificationEmail } from "@/lib/email";
import { auth } from "@/auth";
import { generateAccountNumber, getUserRole } from "@/lib/account";

const verificationLifetimeMs = 7 * 24 * 60 * 60 * 1000;

const registrationSchema = z.object({
  email: z.string().email(),
  phone: z.string().refine(isPossiblePhoneNumber, "Enter a valid phone number."),
  password: z
    .string()
    .min(8)
    .regex(/[a-z]/)
    .regex(/[A-Z]/)
    .regex(/[0-9]/)
    .regex(/[^A-Za-z0-9]/)
    .optional(),
  firstName: z.string().trim().min(1),
  lastName: z.string().trim().min(1),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  citizenship: z.string().min(1),
  address: z.string().trim().min(1),
  address2: z.string().optional(),
  country: z.string().regex(/^[A-Z]{2}$/),
  city: z.string().trim().min(1),
  state: z.string().max(100),
  zip: z.string().trim().min(1).max(20),
  ssn: z.string().regex(/^\d{9}$/),
  idType: z.string().min(1),
  idNumber: z.string().trim().min(1),
  employment: z.string().min(1),
  income: z.string().trim().min(1),
  agree: z.literal(true),
});

export async function POST(request: Request) {
  try {
    const body = registrationSchema.parse(await request.json());
    const applicantAge = getAge(body.dob);

    if (applicantAge === null) {
      return NextResponse.json(
        { error: "Enter a valid date of birth." },
        { status: 400 },
      );
    }

    if (applicantAge < 18) {
      return NextResponse.json(
        { error: "Applicants must be at least 18 years old to open a bank account." },
        { status: 403 },
      );
    }

    const db = await getDatabase();
    const users = db.collection("users");
    const email = body.email.toLowerCase();
    const session = await auth();
    const authenticatedEmail = session?.user?.email?.toLowerCase();
    const existingUser = await users.findOne({ email });
    await users.createIndex({ accountNumber: 1 }, { unique: true, sparse: true });

    if (
      existingUser?.googleSubject &&
      authenticatedEmail === email &&
      !existingUser.applicationStatus
    ) {
      const accountNumber = existingUser.accountNumber || generateAccountNumber();
      await users.updateOne(
        { _id: existingUser._id },
        {
          $set: {
            phone: body.phone,
            firstName: body.firstName,
            lastName: body.lastName,
            dob: body.dob,
            citizenship: body.citizenship,
            address: body.address,
            address2: body.address2 || "",
            country: body.country,
            city: body.city,
            state: body.state,
            zip: body.zip,
            ssnLast4: body.ssn.slice(-4),
            idType: body.idType,
            idNumber: body.idNumber,
            employment: body.employment,
            income: body.income,
            applicationStatus: "received",
            accountNumber,
            role: getUserRole(email),
            updatedAt: new Date(),
          },
        },
      );

      return NextResponse.json(
        {
          id: String(existingUser._id),
          status: "received",
          accountNumber,
          emailVerificationRequired: !existingUser.emailVerifiedAt,
        },
        { status: 201 },
      );
    }

    if (!body.password) {
      return NextResponse.json(
        { error: "Sign in with Google or provide a password to register." },
        { status: 401 },
      );
    }

    await users.createIndex({ emailVerificationExpiresAt: 1 }, { expireAfterSeconds: 0 });

    if (existingUser) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 },
      );
    }

    const passwordHash = await bcrypt.hash(body.password, 12);
    const verificationToken = randomBytes(32).toString("hex");
    const emailVerificationExpiresAt = new Date(Date.now() + verificationLifetimeMs);
    const accountNumber = generateAccountNumber();
    const result = await users.insertOne({
      email,
      phone: body.phone,
      passwordHash,
      firstName: body.firstName,
      lastName: body.lastName,
      dob: body.dob,
      citizenship: body.citizenship,
      address: body.address,
      address2: body.address2 || "",
      country: body.country,
      city: body.city,
      state: body.state,
      zip: body.zip,
      ssnLast4: body.ssn.slice(-4),
      idType: body.idType,
      idNumber: body.idNumber,
      employment: body.employment,
      income: body.income,
      applicationStatus: "received",
      accountNumber,
      role: getUserRole(email),
      balance: 0,
      budgetItems: [],
      savingsGoals: [],
      emailVerificationTokenHash: createHash("sha256").update(verificationToken).digest("hex"),
      emailVerificationExpiresAt,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const verificationUrl = new URL("/verify-email", process.env.AUTH_URL || request.url);
    verificationUrl.searchParams.set("token", verificationToken);

    try {
      await sendWelcomeVerificationEmail({
        email,
        firstName: body.firstName,
        verificationUrl: verificationUrl.toString(),
      });
      await users.updateOne(
        { _id: result.insertedId },
        { $set: { welcomeEmailSentAt: new Date() } },
      );
    } catch (error) {
      await users.deleteOne({ _id: result.insertedId });
      throw error;
    }

    return NextResponse.json(
      {
        id: String(result.insertedId),
        status: "received",
        accountNumber,
        emailVerificationRequired: true,
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Please correct the highlighted application fields.", issues: error.flatten() },
        { status: 400 },
      );
    }

    console.error("Registration failed", error);
    return NextResponse.json(
      { error: "Registration is temporarily unavailable." },
      { status: 500 },
    );
  }
}

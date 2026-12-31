# RideMate: compliance checklist before launch

Written on 31 December 2026. **This is research, not legal advice.** A qualified Indian lawyer, a tax adviser and an insurance adviser have to confirm it.

The same list works inside the website: **RideMate Admin > Legal requirements**. Each entry shows its reason, the evidence and the steps. Two entries lock a switch. In **Settings** a Super Admin can tap a locked switch, write down the missing documents and turn it on in one step. The others are duties and advice for the owner. The website cannot tell whether a document is right. It only keeps who recorded what, and when.

## What each switch needs

This applies whenever somebody switches it on. A switch that was already on when this rule arrived stays on until a reviewer turns it off.

| Switch | Needs on record |
| --- | --- |
| RideMate rides (the main switch; seats can be booked only while it is on) | State licence or written legal opinion (Motor Vehicles Act, section 93) |
| Live payments | The same, and the written approval of Razorpay: its terms do not allow collecting money for other people without it |
| Everything else, Sandbox payments and fraud assistance too | Nothing. A Super Admin decides. |

On 31 December 2026 the owner asked to remove the other locks (insurance position, two-wheelers, policies, grievance officer, business registration, tax, budget, procedure). They are still duties or advice, and they stay on the list. The separate lock on seat bookings and the compulsory approval text for each setting are gone too: a reason is optional, and the audit log keeps who changed what, when, from which value to which.

Ticket payments for trains, buses and flights are separate and not affected.

## Findings

### 1. State licence for the platform (largest risk)

- The Motor Vehicles Act calls a digital intermediary or marketplace where a passenger connects with a driver an **aggregator** (section 2(1A)). Section 93 asks it to hold a licence of the State. Section 193(2) sets a penalty of ₹25,000 to ₹1,00,000 for working without one.
- Section 66 asks for a permit when a vehicle carries people for hire or reward. Private vehicles do not have one. In 2023 a Karnataka minister called paid carpooling in private vehicles illegal.
- The central [Motor Vehicle Aggregator Guidelines, 2025](https://morth.gov.in/backend/documents/uploaded/MV-Aggregators-Guidelines-2025%20-%20English%20and%20Hindi.pdf) apply only where a State adopts them. They let a State allow private motorcycles (clause 23). They have no clause for private car pooling.
- [Maharashtra's 2026 rules](https://simpliance.in/download/file/dXBsb2Fkcy9nb3Z0bm90aWZpY2F0aW9uL05vdGlmaWNhdGlvbiBvZiB0aGUgTWFoYXJhc2h0cmEgTW90b3IgVmVoaWNsZSBBZ2dyZWdhdG9yIFJ1bGVzLCAyMDI2LnBkZg==) allow pooling in private **cars only**: with a licence, at most 14 arrangements in 7 days, at most 25% of the cost for each passenger and 50% in total, the fee shown separately, and a comprehensive policy with passenger cover. RideMate already keeps to the cap of 14, and to cars and the shares in Maharashtra. That is no licence.
- A Motor Vehicles (Amendment) Bill was introduced on [28 December 2026](https://www.businesstoday.in/auto/story/motor-vehicles-amendment-bill-2026-referred-to-standing-committee-after-lok-sabha-introduction-575983-2026-12-28). We have not read its text.
- Calling RideMate a "technology platform" does not settle this. **Ask the lawyer first whether cost sharing without profit needs a licence in each State you want to open.**

### 2. Insurance

- An insurer may refuse a claim when a private vehicle was used for hire or reward. Whether a pure cost share counts is a question for the insurer, in writing.
- The basic third-party policy of a two-wheeler may not cover the person behind the driver.
- RideMate reads the document and says so. "Confirmed" appears only after a reviewer records who at the insurer confirmed it. RideMate has no insurance product.

### 3. Consumer law

- The [Consumer Protection (E-Commerce) Rules, 2020](https://taxguru.in/wp-content/uploads/2020/07/Consumer-Protection-E-Commerce-Rules-2020.pdf) ask for: a company as the operator (rule 4(1)(a)), its legal name, address and contacts, a grievance officer, an answer within 48 hours and a solution within one month, the total price with its parts, and no boxes ticked in advance.
- Terms that take away basic rights can be set aside as unfair (Consumer Protection Act, 2019, section 2(46)). So the liability text keeps the rights that the law gives.

### 4. Rules for online platforms

- The IT Rules, 2021, as [amended in February 2026](https://khaitanco.com/sites/default/files/2026-02/ERGO%20-%20IT%20Rules%20Amendment%20-%2016%20February%202026.pdf): a reminder of the rules every three months, complaints within 7 days, much shorter times for unlawful content (36 hours) and intimate pictures (2 hours). Built: reminder every quarter, 24 hours to confirm, 7 days to decide. **Not built: a team that can act within 2 or 3 hours.**
- We could not confirm in the official text that data must be kept for 180 days.

### 5. Personal data

- The [Digital Personal Data Protection Rules, 2025](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf) start in steps. The main duties come around May 2027: a clear notice, a contact person, telling people about a leak within 72 hours, logs for one year, answers within 90 days.
- The database is in Ireland. Ask the lawyer whether that is allowed for identity documents.

### 6. Money

- The [RBI directions for payment aggregators of 15 September 2025](https://rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=12896) let a payment aggregator collect only for merchants it has a contract with and has checked. RideMate's drivers are not such merchants. **Ask Razorpay in writing whether your account may collect a driver's share and you may pass it on.** Without that, keep payments closed.

### 7. Tax

- [GST circular 240/34/2024](https://gstcouncil.gov.in/sites/default/files/2025-01/circular-no-240-2024.pdf) and section 9(5) deal with ride platforms. How they treat the platform fee and the shared cost of RideMate is not confirmed. Ask a tax adviser, also about the commission of 20% (cars) and 8% (two-wheelers).

## Checklist

- [ ] Written opinion on section 93 and section 66, or a licence, for each State you open
- [ ] Written opinion on two-wheelers
- [ ] Written answer of an insurance adviser on drivers, passengers and the person behind the driver
- [ ] Company registered; legal name, address and contacts published
- [ ] Grievance officer appointed; name, contact and hours published
- [ ] All 32 policies reviewed by the lawyer, every [bracket] filled in, approved by you
- [ ] Limit of liability, court city and applicable law decided with the lawyer
- [ ] Privacy notice, storage country, contact person and retention periods decided
- [ ] Plan for a data leak: written ([INCIDENT_RESPONSE.md](INCIDENT_RESPONSE.md)), a lawyer has to read it. Contact for security reports: to be named
- [ ] Open data questions answered by a lawyer: [PRIVACY_AND_RETENTION.md](PRIVACY_AND_RETENTION.md)
- [ ] Razorpay: written approval for this exact flow of money
- [ ] Tax adviser: GST, invoices, commission, and the ₹2 fee
- [ ] Fraud assistance: budget from your own money, who checks, who approves, who pays
- [ ] At least two active reviewers, with a plan for urgent complaints
- [ ] Permission before the name of any college or company is used
- [ ] One full trip with two real phones

## What was read and what was not

Read in full or in the relevant parts: the central guidelines of 2025, Maharashtra's rules, the E-Commerce Rules, the data protection rules, the RBI directions, and BlaBlaCar's Indian terms (to understand the model; no text was copied). Known only from a law firm's note, a judgment or news: the amended IT Rules, sections 2(1A), 66, 93 and 193, and the Bill of December 2026. **Rules of other States, including Andhra Pradesh, were not checked one by one.**

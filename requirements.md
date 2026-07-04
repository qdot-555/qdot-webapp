
same user email address is getting created as a team user and also as a customer. How to handle it?.  
Boards should be horzontally placed

Add task button next to board  

delegate with message, with message history
skeleton to add the column


description with history tracking -- done 
comments with history tracking -- done

Attachments options --done

due date sorting for tasks in bucket -- completred
assignee sorting
complexity sorting
customer sorting

board owner --done

task should get the new window similar to JIRA to get summary -- done

number of days the board is overdue --done

user role management system -- to be taken at last

create customer from add task screen -- to be taken at last

subtask creation
subtask can be allocated to any assignee (flow to be improved)

assignee workload -- next week

search customer|employee|any entity by name, gst, phone, email, customer name, address, pincode etc
chatbot feature, send message to internal employees of org and also send messages to customers, also send message to vendors -- to be taken last


Reports
employee, team, organization, daywise, monthwise, yearwise -- next week

delegate in a one single step

worklog(
    -- hours spent
    -- days spent
    -- months spent
) -- done

open the task from the dashboard - (for unassigned and all other tasks show in the ribbon) -- we need to check

fetch person data from PAN
  - Implemented via Setu PAN verification (`POST /api/verify/pan`).
  - Triggered from the Profile page "Verify PAN" button; requires PAN saved on the profile and the consent checkbox enabled.
  - Server credentials are read from env vars: `SETU_VERIFY_BASE_URL`, `SETU_CLIENT_ID`, `SETU_CLIENT_SECRET`, `SETU_PRODUCT_INSTANCE_ID`, `SETU_PAN_VERIFY_REASON`.
  - Successful responses update `identity_verification_status = verified` and persist full/first/middle/last name, category, Aadhaar seeding status, Setu verification id and traceId in `identity_verified_metadata`.
fetch business data from GSTIN

login with OTP -- next week

check auth with digilock to prove identity (to show identity) -- done

nationality flag (software generated flag)

due date for (gstfiling, incometax, MCA, TDS, ESI, PF, Professional Tax), to be fetched from server

fetch password based on action type (open app and paste the details to clipboard) --next week

cross organization creation

reports (bar graph with task illustartion).
Allow user to look at this own report. (compare it against allocated work)
legends for graph

Link password to customer table, allow them to update username and password


bug//
1. phone number linked to multiple accounts causes log`in issue
2. login functionality fails with otp change

documentation
reports


chat portal
task related discussion
inline annotations


annotation hangs in Test User account
sync organization related activites based on PAN
How to link owner to org? Aadhr might not work


list tasks by assignee name
search option in task board

collaboration in taskboard, show all details related to task
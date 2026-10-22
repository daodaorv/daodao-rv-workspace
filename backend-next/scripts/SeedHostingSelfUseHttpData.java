import java.sql.*;
import java.util.UUID;

/** Seeds an isolated customer identity and operating hosting application for HTTP acceptance. */
public final class SeedHostingSelfUseHttpData {
    public static void main(String[] args) throws Exception {
        if (args.length < 4) throw new IllegalArgumentException("host port database user [password]");
        String url = "jdbc:mysql://" + args[0] + ":" + args[1] + "/" + args[2]
                + "?useUnicode=true&characterEncoding=utf8&useSSL=false&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true";
        String password = args.length >= 5 ? args[4] : "";
        String suffix = UUID.randomUUID().toString().replace("-", "").substring(0, 6);
        String username = "httpcustomer" + suffix;
        String phone = "139" + String.format("%08d", Math.abs(UUID.randomUUID().getLeastSignificantBits()) % 100000000L);
        try (Connection c = DriverManager.getConnection(url, args[3], password)) {
            String adminHash;
            try (PreparedStatement p = c.prepareStatement("SELECT password FROM sys_user WHERE user_name='admin'")) {
                try (ResultSet r = p.executeQuery()) { if (!r.next()) throw new IllegalStateException("admin fixture missing"); adminHash = r.getString(1); }
            }
            long userId;
            try (PreparedStatement p = c.prepareStatement("INSERT INTO sys_user(dept_id,user_name,nick_name,user_type,password,phonenumber,status,del_flag,create_by,create_time) VALUES(100,?,?, '00', ?, ?, '0','0','http-fixture',NOW(3))", Statement.RETURN_GENERATED_KEYS)) {
                p.setString(1, username); p.setString(2, "HTTP托管客户"); p.setString(3, adminHash); p.setString(4, phone); p.executeUpdate();
                try (ResultSet r = p.getGeneratedKeys()) { r.next(); userId = r.getLong(1); }
            }
            long customerId;
            try (PreparedStatement p = c.prepareStatement("INSERT INTO customer_profile(user_id,display_name,phone_masked,risk_level,status) VALUES(?,?,?,'normal','active')", Statement.RETURN_GENERATED_KEYS)) {
                p.setLong(1, userId); p.setString(2, "HTTP托管客户"); p.setString(3, "***1234"); p.executeUpdate();
                try (ResultSet r = p.getGeneratedKeys()) { r.next(); customerId = r.getLong(1); }
            }
            long applicationId;
            try (PreparedStatement p = c.prepareStatement("INSERT INTO hosting_application(application_no,customer_id,description,status,operator_id) VALUES(?,?,?,'operating',1)", Statement.RETURN_GENERATED_KEYS)) {
                p.setString(1, "HAHTTP" + suffix); p.setLong(2, customerId); p.setString(3, "HTTP托管自用验收申请"); p.executeUpdate();
                try (ResultSet r = p.getGeneratedKeys()) { r.next(); applicationId = r.getLong(1); }
            }
            try (PreparedStatement p = c.prepareStatement("INSERT INTO hosting_vehicle_binding(application_id,vehicle_id,status,bound_by) VALUES(?,?, 'bound',1)")) {
                p.setLong(1, applicationId); p.setLong(2, 5); p.executeUpdate();
            }
            System.out.println("HOSTING_SELF_USE_HTTP_FIXTURE_PASS username=" + username + " phone=" + phone + " customerId=" + customerId + " applicationId=" + applicationId + " vehicleId=5");
        }
    }
}

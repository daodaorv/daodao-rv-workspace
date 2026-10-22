import java.sql.*;
import java.time.LocalDate;

/** Seeds a customer-owned active static-parking application for isolated public HTTP checks. */
public final class SeedStaticParkingPublicHttpData {
    public static void main(String[] args) throws Exception {
        if (args.length < 8) throw new IllegalArgumentException("host port database user password customerId vehicleId packageId");
        String url = "jdbc:mysql://" + args[0] + ":" + args[1] + "/" + args[2]
                + "?useUnicode=true&characterEncoding=utf8&useSSL=false&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true";
        LocalDate start = LocalDate.now().plusDays(10), end = LocalDate.now().plusDays(20);
        try (Connection c = DriverManager.getConnection(url, args[3], args[4]);
             PreparedStatement p = c.prepareStatement(
                     "INSERT INTO static_parking_application(application_no,customer_id,vehicle_id,package_id,start_date,end_date,unit_price_snapshot,amount_snapshot,status,operator_id) VALUES(?,?,?,?,?,?,?,?, 'active',1)", Statement.RETURN_GENERATED_KEYS)) {
            p.setString(1, "HTTP-PUBLIC-SP-" + System.currentTimeMillis()); p.setLong(2, Long.parseLong(args[5]));
            p.setLong(3, Long.parseLong(args[6])); p.setLong(4, Long.parseLong(args[7]));
            p.setDate(5, Date.valueOf(start)); p.setDate(6, Date.valueOf(end));
            p.setBigDecimal(7, new java.math.BigDecimal("100.00")); p.setBigDecimal(8, new java.math.BigDecimal("100.00")); p.executeUpdate();
            try (ResultSet keys = p.getGeneratedKeys()) { keys.next(); System.out.println("STATIC_PARKING_PUBLIC_HTTP_FIXTURE_PASS applicationId=" + keys.getLong(1) + " endDate=" + end); }
        }
    }
}
